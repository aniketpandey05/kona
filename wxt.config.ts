import preact from '@preact/preset-vite';
import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  // WXT builds Firefox as MV2 by default, which silently drops
  // optional_host_permissions, and with it the whole "switch this site on"
  // flow, since every site is granted that way.
  manifestVersion: 3,
  // publicDir is resolved against the project root, not srcDir, so without this
  // the icons sitting next to the source are silently left out of the build.
  publicDir: 'src/public',
  manifest: ({ browser }) => ({
    name: 'Kona',
    description: 'Highlight, note and bookmark anything you read, then jump back to it.',
    // "activeTab" lets the popup see which page you're on when you click the icon, and nothing more.
    // "scripting" lets the extension start highlighting on a site right after you allow it.
    permissions: ['storage', 'unlimitedStorage', 'scripting', 'activeTab', 'contextMenus'],
    // 3e: nothing is built in. Kona installs able to read no site at all, and
    // asks for one while you are standing on a page you want to keep something
    // from. The chat sites are not special; their content scripts are
    // registered at runtime like every other, once you allow them.
    //
    // The browser still says one thing at install: *read and change your data
    // on aniketpandey05.github.io*. That is the library, Kona's own page, which
    // the bridge (bridge.content.ts) has to be on to hand it what you keep.
    // `chrome.management.getPermissionWarningsByManifest` is how to see it,
    // because loading the folder unpacked shows nothing.
    host_permissions: [],
    optional_host_permissions: ['*://*/*'],
    action: { default_title: 'Kona' },
    // Firefox needs an explicit add-on id to be submitted, and a floor: the CSS
    // Custom Highlight API that paints every highlight only arrived in 140, so
    // below that Kona would install and then quietly fail to draw anything.
    // Safari's floor is the same API, which arrived in 17.2 on macOS and iOS
    // alike. Below that Kona would install and then draw nothing.
    // Chrome has had it since 105.
    ...(browser === 'chrome' || browser === 'edge' ? { minimum_chrome_version: '105' } : {}),
    ...(browser === 'safari'
      ? { browser_specific_settings: { safari: { strict_min_version: '17.2' } } }
      : {}),
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'kona@aniketpandey05.github.io',
              strict_min_version: '140.0',
              // Mozilla asks every new add-on to say what it sends home. Kona
              // has no home to send anything to.
              data_collection_permissions: { required: ['none'] },
            },
          },
        }
      : {}),
  }),
  // Hot refresh doesn't work inside content scripts, so leave it off.
  vite: () => ({ plugins: [preact({ prefreshEnabled: false })] }),
});
