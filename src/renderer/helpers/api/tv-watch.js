/**
 * What stands beside a video, from the answer to YouTube's TV app, which is asked with the account.
 * It is given on in the form of the site, so YouTube.js and the page of the video read it as before.
 * This file imports nothing of the app, so that the tests can use it without a build.
 */

import { findAll, getText } from './tv-parser.js'

/** Of the panels the app reads only these */
const PANELS = /^(?:comment-item-section|engagement-panel-comments-section|engagement-panel-macro-markers.*)$/

/**
 * @param {object} data the answer to `next`
 * @returns {{page: object, likes: number | undefined, next: {videoId: string, title: string, author: string} | null} | null} null when YouTube tells nothing about the video
 */
export function toWatchPage(data) {
  const find = (key) => findAll(data, key)[0]
  const video = find('videoMetadataRenderer')
  const owner = find('videoOwnerRenderer')
  if (!video?.title || !owner) { return null }

  const date = [video.publishedTimeText, find('videoDescriptionHeaderRenderer')?.publishDate].map(text => text?.simpleText?.match(/\p{L}{3,} \d{1,2}, \d{4}/u)?.[0]).find(Boolean)
  const overlay = data.playerOverlays?.playerOverlayRenderer
  // The video that YouTube itself would start next
  const nextId = findAll(data.contents?.singleColumnWatchNextResults?.autoplay, 'watchEndpoint')[0]?.videoId
  const textOf = (key) => getText(findAll(overlay?.autoplay, key)[0])

  return {
    likes: find('likeButtonRenderer')?.likeCount,
    next: nextId ? { videoId: nextId, title: textOf('videoTitle'), author: textOf('byline') } : null,
    page: {
      contents: {
        twoColumnWatchNextResults: {
          results: {
            results: {
              contents: [
                {
                  videoPrimaryInfoRenderer: {
                    title: video.title,
                    viewCount: video.viewCount,
                    dateText: { simpleText: date ?? '' },
                    relativeDateText: video.dateText
                  }
                },
                {
                  videoSecondaryInfoRenderer: {
                    owner: { videoOwnerRenderer: toOwner(owner) },
                    description: video.description ?? find('expandableVideoDescriptionBodyRenderer')?.descriptionBodyText
                  }
                }
              ]
            }
          },
          secondaryResults: { secondaryResults: { results: [] } }
        }
      },
      ...overlay?.decoratedPlayerBarRenderer && { playerOverlays: { playerOverlayRenderer: { decoratedPlayerBarRenderer: overlay.decoratedPlayerBarRenderer } } },
      engagementPanels: (data.engagementPanels ?? []).filter(({ engagementPanelSectionListRenderer: panel }) => PANELS.test(panel?.panelIdentifier)).map(shorten)
    }
  }
}

/** Without the menus of the TV app, which YouTube.js does not know */
function toOwner(owner) {
  const { title, thumbnail, badges, subscriberCountText, navigationEndpoint } = owner
  // Several channels have a form of their own
  if (!title) { return owner }

  const { browseEndpoint } = navigationEndpoint ?? {}
  // YouTube.js takes the channel from the link in the name
  const text = title.simpleText ?? title.runs?.map(({ text }) => text).join('')
  return { title: { runs: [{ text, navigationEndpoint: { browseEndpoint } }] }, thumbnail, badges, subscriberCountText, navigationEndpoint: { browseEndpoint } }
}

/** The comments themselves are asked for later */
function shorten({ engagementPanelSectionListRenderer: { panelIdentifier, targetId, header, content } }) {
  const isChapters = panelIdentifier.includes('macro-markers')
  const { title, contextualInfo } = header?.engagementPanelTitleHeaderRenderer ?? {}
  return {
    engagementPanelSectionListRenderer: {
      panelIdentifier,
      targetId,
      header: { engagementPanelTitleHeaderRenderer: { title, contextualInfo } },
      ...isChapters && { content }
    }
  }
}
