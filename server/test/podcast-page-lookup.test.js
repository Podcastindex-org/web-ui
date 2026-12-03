/*
 * Self-contained test: /podcast/:id only looks the podcast up server-side
 * (to fill in the page's title/description/image meta tags) for link-preview
 * and search crawlers. Everyone else gets the default tags and the UI loads
 * the podcast through the proof-of-work protected /api routes.
 *
 * Without this, scrapers fetched /podcast/N from rotating residential IPs and
 * read the meta tags, getting one free upstream API call per request with no
 * proof of work (about 54k a day on 2026-12-02).
 *
 * podcast-index-api is replaced with a stub that counts calls, so this runs
 * offline. Plain Node script, like the other server tests.
 *
 * Run with:  node server/test/podcast-page-lookup.test.js
 */
const assert = require('assert')
const path = require('path')
const fetch = require('node-fetch')

const calls = []
const stubPath = require.resolve('podcast-index-api', {
  paths: [path.join(__dirname, '..')],
})
require.cache[stubPath] = {
  id: stubPath,
  filename: stubPath,
  loaded: true,
  exports: () => ({
    podcastsByFeedId: async (id) => {
      calls.push(['podcastsByFeedId', id])
      return {
        feed: {
          id: Number(id),
          title: 'Stub Feed Title',
          description: '<p>Stub feed description</p>',
          image: 'https://example.com/feed.jpg',
        },
      }
    },
    episodesById: async (id) => {
      calls.push(['episodesById', id])
      return {
        episode: {
          id: Number(id),
          feedTitle: 'Stub Feed Title',
          title: 'Stub Episode Title',
          description: 'Stub episode description',
          image: 'https://example.com/episode.jpg',
        },
      }
    },
  }),
}

process.env.POW_DIFFICULTY = '0'
process.env.LOG_REQUESTS = 'false'
const app = require('../index')

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36'

async function run() {
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const { port } = server.address()
  const base = `http://127.0.0.1:${port}`

  let failures = 0
  const check = (name, fn) => {
    try {
      fn()
      console.log(`  ok   - ${name}`)
    } catch (err) {
      failures++
      console.error(`  FAIL - ${name}\n         ${err.message}`)
    }
  }
  const get = async (urlPath, userAgent) => {
    calls.length = 0
    const res = await fetch(base + urlPath, {
      timeout: 5000,
      headers: userAgent === undefined ? {} : { 'User-Agent': userAgent },
    })
    return { status: res.status, body: await res.text(), calls: [...calls] }
  }

  try {
    // --- Browsers and scrapers: no server-side lookup, default tags ---
    const browser = await get('/podcast/920666', BROWSER_UA)
    check('browser gets the page', () => assert.strictEqual(browser.status, 200))
    check('browser request makes no API call', () =>
      assert.deepStrictEqual(browser.calls, [])
    )
    check('browser gets the default title', () =>
      assert.match(browser.body, /<title>Podcast \| Podcastindex.org<\/title>/)
    )

    const browserEpisode = await get('/podcast/920666?episode=123', BROWSER_UA)
    check('browser episode request makes no API call', () =>
      assert.deepStrictEqual(browserEpisode.calls, [])
    )

    const noUa = await get('/podcast/920666', '')
    check('request without a User-Agent makes no API call', () =>
      assert.deepStrictEqual(noUa.calls, [])
    )

    // --- Link-preview and search crawlers: lookup and real tags ---
    for (const ua of [
      'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      'Twitterbot/1.0',
      'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
      'Discordbot/2.0; +https://discordapp.com',
      'WhatsApp/2',
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'Mastodon/4.3.0 (http.rb/5.2.0; +https://mastodon.social/)',
      'Mozilla/5.0 (compatible; Bluesky Cardyb/1.1; +mailto:support@bsky.app)',
    ]) {
      const bot = await get('/podcast/920666', ua)
      check(`${ua.slice(0, 30)}... gets the podcast lookup`, () =>
        assert.deepStrictEqual(bot.calls, [['podcastsByFeedId', '920666']])
      )
      check(`${ua.slice(0, 30)}... gets the podcast title`, () =>
        assert.match(bot.body, /<title>Stub Feed Title \| Podcastindex.org<\/title>/)
      )
    }

    const botEpisode = await get(
      '/podcast/920666?episode=123',
      'facebookexternalhit/1.1'
    )
    check('crawler episode request looks up the episode', () =>
      assert.deepStrictEqual(botEpisode.calls, [['episodesById', '123']])
    )
    check('crawler episode request gets the episode title', () =>
      assert.match(
        botEpisode.body,
        /<title>Stub Feed Title \| Stub Episode Title \| Podcastindex.org<\/title>/
      )
    )
  } finally {
    server.close()
  }

  if (failures > 0) {
    console.error(`\n${failures} check(s) failed`)
    process.exit(1)
  }
  console.log('\nAll checks passed')
  process.exit(0)
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
