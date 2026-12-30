<template>
  <div
    ref="layout"
    class="videoLayout"
    :class="{
      isLoading,
      useTheatreMode: useTheatreMode && !isLoading,
      noSidebar: !theatrePossible,
      shorts: isShort,
      panelOpen: shortsPanel !== null
    }"
  >
    <ShortsNavigation
      v-if="isShort"
      :id="videoId"
      ref="shortsNavigation"
      :channel-id="channelId"
      :has-message="!isLoading && (isUpcoming || !!errorMessage)"
      @preload="preloadShort"
    />
    <ft-loader
      v-if="isLoading"
      :fullscreen="true"
    />
    <div
      v-if="(isFamilyFriendly || !showFamilyFriendlyOnly)"
      class="videoArea"
    >
      <div class="videoAreaMargin">
        <CastPlayer
          v-if="isCasting && !isLoading && !isUpcoming && !errorMessage"
          ref="player"
          :video-id="videoId"
          :start-time="startTimeSeconds"
          :thumbnail="thumbnail"
          :watching-playlist="watchingPlaylist"
          :is-short="isShort"
          class="videoPlayer"
          @loaded="handleVideoLoaded"
          @timeupdate="updateCurrentChapter"
          @ended="handlePlayerEnded"
          @skip-to-next="handleSkipToNext"
          @skip-to-prev="handleSkipToPrev"
        />
        <ft-shaka-video-player
          v-else-if="!isLoading && (!isUpcoming || playabilityStatus === 'OK') && !errorMessage"
          ref="player"
          :manifest-src="manifestSrc"
          :manifest-mime-type="manifestMimeType"
          :sabr-data="sabrData"
          :loudness="loudness"
          :legacy-formats="legacyFormats"
          :start-time="startTimeSeconds"
          :captions="captions"
          :hls-audio-metadata="hlsAudioMetadata"
          :storyboard-src="videoStoryboardSrc"
          :format="activeFormat"
          :thumbnail="thumbnail"
          :video-id="videoId"
          :channel-id="channelId"
          :chapters="videoChapters"
          :current-chapter-index="videoCurrentChapterIndex"
          :chapters-src="chaptersSrc"
          :title="videoTitle"
          :theatre-possible="theatrePossible"
          :use-theatre-mode="useTheatreMode"
          :autoplay-possible="autoplayPossible"
          :autoplay-enabled="autoplayEnabled"
          :watching-playlist="watchingPlaylist"
          :vr-projection="vrProjection"
          :start-in-fullscreen="startNextVideoInFullscreen"
          :start-in-fullwindow="startNextVideoInFullwindow"
          :start-in-pip="startNextVideoInPip"
          :is-short="isShort"
          :can-translate="canTranslate"
          :current-playback-rate="currentPlaybackRate"
          :delay-load-until-unix="adEndTimeUnixMs"
          :next-videos="endScreenVideos"
          class="videoPlayer"
          @error="handlePlayerError"
          @loaded="handleVideoLoaded"
          @timeupdate="updateCurrentChapter"
          @ended="handlePlayerEnded"
          @toggle-theatre-mode="useTheatreMode = !useTheatreMode"
          @toggle-autoplay="toggleAutoplay"
          @playback-rate-updated="updatePlaybackRate"
          @skip-to-next="handleSkipToNext"
          @skip-to-prev="handleSkipToPrev"
          @player-reload-requested="onSabrReloadRequested"
          @voice-over="$refs.videoInfo.openVoiceOver()"
        />
        <div
          v-if="!isLoading && (isUpcoming || errorMessage)"
          class="videoPlayer"
        >
          <img
            v-if="!isUpcoming || playabilityStatus !== 'OK'"
            :src="thumbnail"
            class="videoThumbnail"
            :class="{ 'videoThumbnailBorder': thumbnailOnly }"
            alt=""
          >
          <div
            v-if="isUpcoming"
            class="premiereDate"
            :class="{trailer: isUpcoming && playabilityStatus === 'OK'}"
          >
            <font-awesome-icon
              :icon="['fas', 'satellite-dish']"
              class="premiereIcon"
            />
            <p
              v-if="upcomingTimestamp !== null"
              class="premiereText"
            >
              <span
                class="premiereTextTimeLeft"
              >
                {{ $t("Video.Premieres") }} {{ upcomingTimeLeft }}
              </span>
              <br>
              <span
                class="premiereTextTimestamp"
              >
                {{ upcomingTimestamp }}
              </span>
            </p>
            <p
              v-else
              class="premiereText"
            >
              {{ $t("Video.Starting soon, please refresh the page to check again") }}
            </p>
          </div>
          <div
            v-else-if="errorMessage"
            class="errorContainer"
          >
            <div
              class="errorWrapper"
            >
              <font-awesome-icon
                :icon="customErrorIcon || ['fas', 'exclamation-circle']"
                aria-hidden="true"
                class="errorIcon"
              />
              <p
                class="errorMessage"
              >
                {{ errorMessage }}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
    <ft-age-restricted
      v-if="(!isLoading && !isFamilyFriendly && showFamilyFriendlyOnly)"
      class="ageRestricted"
    />
    <div
      v-if="!thumbnailOnly && (isFamilyFriendly || !showFamilyFriendlyOnly)"
      class="infoArea"
    >
      <watch-video-info
        v-if="!isLoading"
        :id="videoId"
        ref="videoInfo"
        :is-casting="isCasting"
        :title="videoTitle"
        :channel-id="channelId"
        :channel-name="channelName"
        :channel-thumbnail="channelThumbnail"
        :published="videoPublished"
        :premiere-date="premiereDate"
        :subscription-count-text="channelSubscriptionCountText"
        :like-count="videoLikeCount"
        :dislike-count="videoDislikeCount"
        :view-count="videoViewCount"
        :get-timestamp="getTimestamp"
        :is-live-content="isLiveContent"
        :is-live="isLive"
        :is-upcoming="isUpcoming"
        :playlist-id="playlistId"
        :get-playlist-state="getPlaylistState"
        :length-seconds="videoLengthSeconds"
        :video-thumbnail="thumbnail"
        :in-user-playlist="!!selectedUserPlaylist"
        :is-unlisted="isUnlisted"
        :content-disclosures="contentDisclosures"
        :can-save-watched-progress="canSaveWatchProgress"
        :can-translate="canTranslate && (!isCasting || cast.relay)"
        :is-short="isShort"
        :comment-count-text="commentCountText"
        :comments-off="commentCount === 'off'"
        :sabr-data="isLive ? null : sabrData"
        :get-video="() => $refs.player?.getVideo()"
        class="watchVideo"
        :class="{ theatreWatchVideo: useTheatreMode }"
        @change-format="handleFormatChange"
        @pause-player="pausePlayer"
        @save-watched-progress="handleWatchProgressManualSave"
        @reload-player="onManualReloadRequested"
        @toggle-panel="toggleShortsPanel"
        @next-short="$refs.shortsNavigation.showNext()"
      />
      <button
        v-if="isAndroid && !isShort && !isLoading && !isLive && !hideComments"
        class="commentsCard"
        type="button"
        :disabled="commentCount === 'off'"
        @click="toggleShortsPanel('comments')"
      >
        <strong>{{ $t('Comments.Comments') }}</strong>
        {{ commentCount === 'off' ? $t('Comments.Comments are turned off') : commentCountText }}
      </button>
      <ShortsPanel
        v-if="(isShort || isAndroid) && shortsPanel"
        :key="shortsPanel"
        :title="shortsPanel === 'comments' ? $t('Comments.Comments') : isAndroid ? $t('App.Description') : videoTitle"
        :count="shortsPanel === 'comments' ? commentCountText : ''"
        @close="toggleShortsPanel(shortsPanel)"
      >
        <ft-loader v-if="isLoading" />
        <p
          v-else-if="shortsPanel === 'comments' && commentCount === 'off'"
          class="commentsOff"
        >
          {{ $t('Comments.Comments are turned off') }}
        </p>
        <CommentSection
          v-else-if="shortsPanel === 'comments'"
          :id="videoId"
          :key="videoId"
          :channel-thumbnail="channelThumbnail"
          :channel-name="channelName"
          :video-player-ready="videoPlayerLoaded"
          in-panel
          @count-change="changeCommentCount"
          @count-loaded="commentCount = $event"
          @timestamp-event="changeTimestamp"
        />
        <template v-else>
          <h3
            v-if="isAndroid"
            class="panelVideoTitle"
            dir="auto"
          >
            {{ videoTitle }}
          </h3>
          <RouterLink
            class="shortChannel"
            :to="`/channel/${channelId}`"
          >
            <img
              :src="channelThumbnail"
              alt=""
            >
            <span dir="auto">{{ channelName }}</span>
          </RouterLink>
          <ul class="shortFacts">
            <li
              v-for="{ value, label } in shortFacts"
              :key="label"
            >
              <strong>{{ value }}</strong>
              {{ label }}
            </li>
          </ul>
          <watch-video-description
            v-if="!hideVideoDescription"
            always-open
            :description="videoDescription"
            :description-html="videoDescriptionHtml"
            :license="license"
            :content-disclosures="contentDisclosures"
            @timestamp-event="changeTimestamp"
          />
        </template>
      </ShortsPanel>
      <watch-video-chapters
        v-if="!isShort && !hideChapters && !isLoading && videoChapters.length > 0"
        :chapters="videoChapters"
        :current-chapter-index="videoCurrentChapterIndex"
        :kind="videoChaptersKind"
        class="watchVideo"
        :class="{ theatreWatchVideo: useTheatreMode }"
        @timestamp-event="changeTimestamp"
      />
      <watch-video-description
        v-if="!isShort && !isLoading && !hideVideoDescription"
        :metrics="videoMetrics"
        :description="videoDescription"
        :description-html="videoDescriptionHtml"
        :license="license"
        :content-disclosures="contentDisclosures"
        class="watchVideo"
        :class="{ theatreWatchVideo: useTheatreMode }"
        @timestamp-event="changeTimestamp"
        @click.capture="openDescription"
      />
      <CommentSection
        v-if="!isAndroid && !isShort && !isLoading && !isLive && !hideComments"
        :id="videoId"
        class="watchVideo"
        :class="{ theatreWatchVideo: useTheatreMode }"
        :channel-thumbnail="channelThumbnail"
        :channel-name="channelName"
        :video-player-ready="videoPlayerLoaded"
        :count="commentCountText"
        @count-change="changeCommentCount"
        @count-loaded="commentCount = $event"
        @timestamp-event="changeTimestamp"
      />
    </div>
    <div
      v-if="!isShort && (isFamilyFriendly || !showFamilyFriendlyOnly)"
      class="sidebarArea"
    >
      <watch-video-live-chat
        v-if="!isLoading && !thumbnailOnly && !hideLiveChat && (isLive || isUpcoming)"
        :live-chat="liveChat"
        :video-id="videoId"
        :channel-id="channelId"
        class="watchVideoSideBar watchVideoPlaylist"
        :class="{ theatrePlaylist: useTheatreMode }"
      />
      <watch-video-playlist
        v-if="watchingPlaylist"
        v-show="!isLoading"
        ref="watchVideoPlaylist"
        :watch-view-loading="isLoading"
        :playlist-id="playlistId"
        :playlist-type="playlistType"
        :video-id="videoId"
        :playlist-item-id="playlistItemId"
        class="watchVideoSideBar watchVideoPlaylist"
        :class="{ theatrePlaylist: useTheatreMode }"
        @pause-player="pausePlayer"
      />
      <watch-video-recommendations
        v-if="!isLoading && !thumbnailOnly && !hideRecommendedVideos && (!isAndroid || videoPlayerLoaded || isUpcoming || errorMessage)"
        :data="recommendedVideos"
        class="watchVideoSideBar watchVideoRecommendations"
        :class="{
          theatreRecommendations: useTheatreMode,
          watchVideoRecommendationsLowerCard: watchingPlaylist || isLive,
          watchVideoRecommendationsNoCard: !watchingPlaylist || !isLive
        }"
        @pause-player="pausePlayer"
      />
    </div>
  </div>
</template>

<script src="./Watch.js" />
<style scoped src="./Watch.scss" lang="scss" />
