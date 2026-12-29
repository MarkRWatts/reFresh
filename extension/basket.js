// Talks to Ocado from inside an open www.ocado.com tab, using that tab's own
// session. These are the calls Ocado's own pages make, not a published API, so
// every answer is checked and anything unexpected stops with a message.
(() => {
  const CART = "/api/cart/v1/carts/active";
  const SORT = "?cartProductSorting=CATEGORIES";
  const CHANGED = "Ocado's site has changed, so this extension needs updating. Check your basket before you order.";
  const LOOKUPS_AT_ONCE = 4;

  async function readSession() {
    const res = await fetch("/", { credentials: "same-origin" });
    if (!res.ok) throw new Error(`Ocado didn't answer (error ${res.status}). Try again in a minute.`);
    const html = await res.text();
    const loggedIn = /"isLoggedIn":(true|false)/.exec(html);
    if (!loggedIn) throw new Error(CHANGED);
    return { loggedIn: loggedIn[1] === "true", token: /"csrf":\{"token":"([^"]+)"/.exec(html)?.[1] ?? null };
  }

  /** Packs in the basket by Ocado's internal product id, and the basket's total. */
  async function readBasket() {
    const res = await fetch(CART + SORT, { credentials: "same-origin" });
    if (!res.ok) throw new Error(`Ocado wouldn't show the basket (error ${res.status}).`);
    const cart = await res.json();
    if (!Array.isArray(cart.items) || cart.items.some((i) => !i.productId || !Number.isFinite(i.quantity))) {
      throw new Error(CHANGED);
    }
    const total = cart.totals?.itemPriceAfterPromos;
    return {
      packs: new Map(cart.items.map((i) => [i.productId, i.quantity])),
      total: total?.currency === "GBP" ? `£${total.amount}` : null,
    };
  }

  /** The number in a product's web address isn't the id the basket uses, so each one is looked up. */
  async function findProduct(sku) {
    const res = await fetch(`/api/webproductpagews/v5/products/bop?retailerProductId=${sku}`, {
      credentials: "same-origin",
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Ocado didn't answer (error ${res.status}). Try again in a minute.`);
    const { product } = await res.json();
    if (product?.retailerProductId !== sku || !product.productId || typeof product.available !== "boolean") {
      throw new Error(CHANGED);
    }
    return { id: product.productId, available: product.available };
  }

  async function findProducts(items) {
    const found = new Array(items.length);
    let next = 0;
    async function work() {
      while (next < items.length) {
        const index = next++;
        found[index] = await findProduct(items[index].sku);
      }
    }
    await Promise.all(Array.from({ length: LOOKUPS_AT_ONCE }, work));
    return items.map((item, i) => ({ ...item, product: found[i] }));
  }

  /**
   * What to add for each item. Only ever tops up to the number on the list, so
   * running it twice adds nothing the second time, and nothing is taken out.
   */
  function planItems(items, basket) {
    return items.map((item) => {
      if (!item.product) return { ...item, inBasket: 0, add: 0, problem: "No longer sold by Ocado" };
      const inBasket = basket.packs.get(item.product.id) ?? 0;
      const add = Math.max(0, item.packs - inBasket);
      if (add > 0 && !item.product.available) return { ...item, inBasket, add: 0, problem: "Out of stock" };
      return { ...item, inBasket, add, problem: null };
    });
  }

  async function prepare(items) {
    const { loggedIn } = await readSession();
    if (!loggedIn) return { loggedIn };
    const found = await findProducts(items);
    const basket = await readBasket();
    return { loggedIn, items: planItems(found, basket) };
  }

  async function fill(items) {
    const { loggedIn, token } = await readSession();
    if (!loggedIn) return { loggedIn };
    if (!token) throw new Error(CHANGED);
    // Planned again because the basket may have changed while the list was on screen.
    const plan = planItems(items, await readBasket());
    const changes = plan.filter((i) => i.add > 0).map((i) => ({ productId: i.product.id, quantity: i.add }));
    if (changes.length > 0) {
      const res = await fetch(`${CART}/apply-quantity${SORT}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json; charset=utf-8", "x-csrf-token": token },
        body: JSON.stringify(changes), // each quantity is a change, not a total
      });
      if (!res.ok) throw new Error(`Ocado refused to add the list (error ${res.status}). Check your basket.`);
    }
    // Ocado answers "OK" even when it skips a product, so the basket itself is
    // the only proof of what went in.
    const after = await readBasket();
    return {
      loggedIn,
      total: after.total,
      items: plan.map((item) => {
        const inBasket = item.product ? (after.packs.get(item.product.id) ?? 0) : 0;
        const short = !item.problem && inBasket < item.packs;
        return {
          ...item,
          inBasket,
          added: Math.max(0, inBasket - item.inBasket),
          problem: short ? `Ocado only added up to ${inBasket} of ${item.packs}` : item.problem,
        };
      }),
    };
  }

  globalThis.refreshOcadoBasket = { prepare, fill };
})();
