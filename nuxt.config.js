const primaryColor = '#555';
const isProduction = process.env.NODE_ENV === 'production';
const siteName = process.env.SITE_NAME || 'SteamKey.Trade';
const siteUrl = process.env.SITE_URL || 'https://steamkey.trade';
const siteDescription = process.env.SITE_DESCRIPTION || 'SteamKey.Trade is a community-driven platform where gamers can safely and easily trade their Steam keys.';
const ogImage = '/opengraph.png';

export default {
  modules: [
    'vuetify-nuxt-module',
    '@nuxtjs/supabase',
    '@pinia/nuxt',
    'pinia-plugin-persistedstate/nuxt',
    '@nuxt/eslint',
    '@nuxt/fonts'
  ],

  ssr: false,

  devtools: { enabled: false },

  app: {
    head: {
      title: siteName,
      htmlAttrs: { lang: 'en', dir: 'ltr' },
      meta: [
        { charset: 'utf-8' },
        { 'http-equiv': 'X-UA-Compatible', 'content': 'IE=edge' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover, minimum-scale=1, user-scalable=no' },
        { name: 'description', content: siteDescription },
        { name: 'theme-color', content: primaryColor },
        { name: 'robots', content: isProduction ? 'index, follow' : 'noindex, nofollow' },
        { name: 'designer', content: 'Revadike' },
        { name: 'theme-color', content: primaryColor },
        { name: 'msapplication-navbutton-color', content: primaryColor },
        { name: 'apple-mobile-web-app-status-bar-style', content: primaryColor },

        // Open Graph
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: siteName },
        { property: 'og:url', content: siteUrl },
        { property: 'og:title', content: siteName },
        { property: 'og:description', content: siteDescription },
        { property: 'og:image', content: `${siteUrl}${ogImage}` },
        { property: 'og:image:alt', content: siteName },

        // Twitter Card
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:site', content: '@Revadike' },
        { name: 'twitter:title', content: siteName },
        { name: 'twitter:description', content: siteDescription },
        { name: 'twitter:image', content: `${siteUrl}${ogImage}` }
      ],
      link: [
        { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' },
        { rel: 'canonical', href: siteUrl }
      ]
    }
  },

  css: [
    '@mdi/font/css/materialdesignicons.css',
    '@@/public/icomoon/style.css'
  ],

  runtimeConfig: {
    public: {
      siteName,
      isProduction
    }
  },

  build: {
    transpile: ['vuetify']
  },

  experimental: {
    // Avoid Nuxt's inline `#entry` import map: extensions or edge injections can start modules before Firefox accepts the map.
    // @see https://github.com/nuxt/nuxt/pull/33075
    entryImportMap: false
  },

  compatibilityDate: '2024-08-13',

  nitro: {
    preset: 'cloudflare-pages',
    prerender: {
      ignore: ['/404']
    }
  },

  vite: {
    optimizeDeps: {
      include: [
        // Supabase and its dependencies
        'cookie',
        '@supabase/postgrest-js',
        '@supabase/supabase-js',

        // Vue Devtools
        '@vue/devtools-kit',

        // JSON Schema
        'ajv',
        'ajv-formats',

        // others
        'lodash/debounce',
        'uuid',
        'json-to-csv-export',
        'jsonata',
        'markdown-it',
        'cropperjs/dist/cropper.esm',
        '@scalar/api-reference'
      ]
    }
  },

  hooks: {
    'vite:extendConfig'(viteConfig) {
      // @nuxt/vite-builder still sets the pre-Vite-8.4 `css.devSourcemap` option, which Vite 8.4 warns about on every dev start.
      // @see https://github.com/nuxt/nuxt/issues/37334
      const { css } = viteConfig;

      if (css?.devSourcemap === undefined) {
        return;
      }

      if (css.devSourcemap) {
        viteConfig.dev = { ...viteConfig.dev, sourcemap: { js: true, css: true } };
      }

      delete css.devSourcemap;
    }
  },

  eslint: {
    config: {
      stylistic: true
    }
  },

  fonts: {
    defaults: {
      weights: [400, 500, 700],
      styles: ['normal']
    }
  },

  piniaPluginPersistedstate: {
    storage: 'localStorage'
  },

  supabase: {
    redirect: false // We handle redirects ourselves with Nuxt middleware
  },

  vuetify: {
    moduleOptions: {
      // Composables are imported explicitly (app/AGENTS.md); skipping Vuetify's auto-imports avoids the `useLayout` collision notice.
      importComposables: false
    },
    vuetifyOptions: './app/vuetify.config.js'
  }
};
