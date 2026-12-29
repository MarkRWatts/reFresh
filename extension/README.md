# reFresh to Ocado

A browser extension for Chrome and Safari that adds the week's reFresh list to an Ocado basket.

1. In reFresh, open **This week**, then **Ocado list**. Tick what you need and adjust the packs.
2. Click the extension's toolbar button. It opens Ocado and shows what it will add.
3. Choose **Add**. The panel then says what went in and what needs doing by hand.

It tops the basket up to the number on the list. Running it twice adds nothing the second time, and it never takes anything out. It doesn't book slots or pay.

You need to be logged in to Ocado in the same browser. The extension uses that tab's session and never sees or stores a password. The list is kept in memory for up to two hours, so that you can log in and carry on.

## Install

**Chrome:** open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick this folder.

**Safari (Mac with Xcode):** Safari needs the extension inside a signed app:

```bash
xcrun safari-web-extension-converter extension --app-name "reFresh to Ocado" \
  --bundle-identifier com.markrwatts.refresh-to-ocado --macos-only --copy-resources --project-location <folder>
```

Build it in Xcode with your own signing team, open the app once, then turn the extension on in Safari's settings. The first time it opens Ocado, Safari may show "!" on the button. Click it on the Ocado tab and allow access to the site.

## Using it with your own reFresh

Change the first address in `host_permissions` in `manifest.json`. Nothing else holds the address.

## How it works

- `background.js` handles the toolbar button: it reads the list from the page's `data-ocado-order` attribute and passes it to an Ocado tab.
- `basket.js` makes the Ocado calls. They are the ones Ocado's own site uses, not a published API, so they can change without notice. Ocado answers "OK" even when it skips a product, which is why the basket is read again afterwards.
- `panel.js` draws the panel.
