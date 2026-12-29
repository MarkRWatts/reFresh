// The panel shown over the page. Built with DOM calls and textContent only, so
// a product name can never be read as HTML.
(() => {
  const CSS = `
    .panel { position: fixed; top: 16px; right: 16px; z-index: 2147483647; box-sizing: border-box; display: flex; flex-direction: column;
      width: min(360px, calc(100vw - 32px)); max-height: calc(100vh - 32px); padding: 16px; border: 1px solid #d4d4d8; border-radius: 16px;
      background: #fff; color: #18181b; box-shadow: 0 8px 30px rgb(0 0 0 / 0.2); font: 14px/1.45 system-ui, sans-serif; }
    h2 { margin: 0 0 4px; font-size: 16px; }
    p { margin: 0 0 12px; }
    ul { flex: 1; min-height: 0; margin: 0 0 12px; padding: 0; overflow-y: auto; list-style: none; }
    li { padding: 8px 0; border-top: 1px solid #e4e4e7; }
    li div { color: #52525b; font-size: 12px; }
    li .problem { color: #b91c1c; }
    .buttons { display: flex; gap: 8px; }
    button { flex: 1; padding: 9px; border: 1px solid #a1a1aa; border-radius: 8px; background: #fff; color: inherit; font: inherit; cursor: pointer; }
    button.main { border-color: #166534; background: #166534; color: #fff; }
  `;

  const packs = (n) => `${n} pack${n === 1 ? "" : "s"}`;
  const total = (items, key) => items.reduce((sum, item) => sum + item[key], 0);

  function element(tag, { text, className, onClick } = {}, children = []) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    if (onClick) el.addEventListener("click", onClick);
    el.append(...children);
    return el;
  }

  globalThis.refreshOcadoPanel = ({ message, items }) => {
    document.getElementById("refresh-ocado-panel")?.remove();
    const host = element("div");
    host.id = "refresh-ocado-panel";
    const shadow = host.attachShadow({ mode: "open" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    shadow.adoptedStyleSheets = [sheet];
    const panel = element("section", { className: "panel" });
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "reFresh to Ocado");
    shadow.append(panel);
    // Beside <body>, not in it, so Ocado redrawing its page leaves this alone.
    document.documentElement.append(host);

    const close = { text: "Close", onClick: () => host.remove() };

    function show({ title = "reFresh to Ocado", text, rows = [], buttons = [close] }) {
      const status = element("p", { text });
      status.setAttribute("role", "status");
      panel.replaceChildren(
        element("h2", { text: title }),
        status,
        ...(rows.length > 0 ? [element("ul", {}, rows)] : []),
        element("div", { className: "buttons" }, buttons.map((b) => element("button", b))),
      );
    }

    const row = (item, note) =>
      element("li", { text: item.name }, [
        element("div", { text: item.problem ?? note, className: item.problem ? "problem" : "" }),
      ]);
    // Problems first: they are what needs doing by hand.
    const byProblem = (list) => [...list].sort((a, b) => Number(!!b.problem) - Number(!!a.problem));

    const askToLogIn = () =>
      show({ text: "Log in to Ocado in this tab, then click the reFresh button in the toolbar again." });

    async function attempt(step) {
      try {
        await step();
      } catch (error) {
        show({
          text: error instanceof Error ? error.message : String(error),
          buttons: [close, { text: "Try again", className: "main", onClick: () => attempt(check) }],
        });
      }
    }

    async function check() {
      show({ text: `Checking ${items.length} product${items.length === 1 ? "" : "s"}…` });
      const result = await globalThis.refreshOcadoBasket.prepare(items);
      if (!result.loggedIn) return askToLogIn();
      const adding = total(result.items, "add");
      const problems = result.items.filter((i) => i.problem).length;
      show({
        text:
          (adding > 0 ? `Ready to add ${packs(adding)}.` : "There is nothing to add.") +
          (problems > 0 ? ` ${problems} can't be added.` : ""),
        rows: byProblem(result.items).map((i) =>
          row(
            i,
            i.add === 0
              ? `Already in your basket (${i.inBasket})`
              : i.inBasket > 0
                ? `Add ${i.add}, as ${i.inBasket} already in your basket`
                : `Add ${i.add}`,
          ),
        ),
        buttons:
          adding > 0
            ? [close, { text: `Add ${packs(adding)}`, className: "main", onClick: () => attempt(() => add(result.items)) }]
            : [close],
      });
    }

    async function add(checked) {
      show({ text: "Adding to your basket…", buttons: [] });
      const result = await globalThis.refreshOcadoBasket.fill(checked);
      if (!result.loggedIn) return askToLogIn();
      const problems = result.items.filter((i) => i.problem).length;
      show({
        title: problems > 0 ? "Added, with some gaps" : "Your list is in the basket",
        text:
          `Added ${packs(total(result.items, "added"))}.` +
          (problems > 0 ? ` ${problems} need${problems === 1 ? "s" : ""} sorting out by hand.` : "") +
          (result.total ? ` Your basket is now ${result.total}.` : ""),
        rows: byProblem(result.items).map((i) => row(i, `${i.inBasket} in your basket`)),
        buttons: [close, { text: "Reload to see it", className: "main", onClick: () => location.reload() }],
      });
    }

    if (message) show({ text: message });
    else attempt(check);
  };
})();
