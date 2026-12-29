<template>
  <div
    :id="id"
    class="comment"
    :class="{ hasThread: hasReplies && !showReplies && !isReplying && ownReplies.length === 0 && !comment.isPinned }"
  >
    <FtIconButton
      v-if="isOwn && videoId && comment.id"
      class="commentMenu"
      :title="$t('App.Delete')"
      :icon="['fas', 'trash']"
      theme="base-no-default"
      :size="18"
      :padding="8"
      @click="showDeletePrompt = true"
    />
    <FtPrompt
      v-if="showDeletePrompt"
      :label="$t('App.Delete comment question')"
      :option-names="[$t('App.Delete'), $t('Cancel')]"
      :option-values="['delete', 'cancel']"
      autosize
      is-first-option-destructive
      @click="handleDeletePrompt"
    />
    <component
      :is="enableChannelLinks ? 'router-link' : 'div'"
      :to="`/channel/${comment.authorId}`"
      tabindex="-1"
    >
      <!-- Hide comment photo only if it isn't the video uploader -->
      <div
        v-if="hideCommentPhotos && !comment.isOwner"
        class="commentThumbnailHidden"
        dir="auto"
      >
        {{ comment.author.substring(1, 2) }}
      </div>
      <img
        v-else
        :src="comment.authorThumb"
        alt=""
        class="commentThumbnail"
      >
    </component>
    <p
      v-if="comment.isPinned"
      class="commentPinned"
    >
      <FontAwesomeIcon
        :icon="['fas', 'thumbtack']"
      />
      {{ $t("Comments.Pinned by") }} <bdi>{{ channelName }}</bdi>
    </p>
    <p
      class="commentAuthorWrapper"
    >
      <component
        :is="enableChannelLinks ? 'router-link' : 'span'"
        class="commentAuthor"
        dir="auto"
        :class="{
          commentOwner: comment.isOwner
        }"
        :to="`/channel/${comment.authorId}`"
      >
        {{ comment.author }}
      </component>
      <img
        v-if="comment.isMember"
        :src="comment.memberIconUrl"
        :title="$t('Comments.Member')"
        :aria-label="$t('Comments.Member')"
        class="commentMemberIcon"
        alt=""
      >
      <img
        v-if="isSubscribedToChannel(comment.authorId)"
        :title="$t('Comments.Subscribed')"
        :aria-label="$t('Comments.Subscribed')"
        class="commentSubscribedIcon"
        alt=""
      >
      <span class="commentDate">
        {{ comment.time }}
      </span>
    </p>
    <FtTimestampCatcher
      class="commentText"
      :input-html="comment.text"
      @timestamp-event="onTimestamp"
    />
    <p class="commentLikeCount">
      <template
        v-if="!hideCommentLikes"
      >
        <FontAwesomeIcon
          :icon="['fas', 'thumbs-up']"
        />
        {{ formattedLikeCount }}
      </template>
      <span
        v-if="comment.isHearted"
        class="commentHeartBadge"
      >
        <img
          :src="channelThumbnail"
          :title="$t('Comments.Hearted')"
          :aria-label="$t('Comments.Hearted')"
          class="commentHeartBadgeImg"
          alt=""
        >
        <FontAwesomeIcon
          :icon="['fas', 'heart']"
          class="commentHeartBadgeWhite"
        />
        <FontAwesomeIcon
          :icon="['fas', 'heart']"
          class="commentHeartBadgeRed"
        />
      </span>
      <button
        v-if="videoId && comment.id"
        class="tonalButton replyButton"
        type="button"
        @click="isReplying = !isReplying"
      >
        {{ $t('App.Reply') }}
      </button>
    </p>
    <CommentComposer
      v-if="isReplying"
      class="replyComposer"
      :video-id="videoId"
      :reply-to="comment"
      @created="addReply"
      @close="isReplying = false"
    />
    <div
      v-if="ownReplies.length > 0"
      class="commentReplies"
    >
      <FtComment
        v-for="reply in ownReplies"
        :id="`${id}-own-${reply.id}`"
        :key="reply.id"
        :comment="reply"
        :channel-name="channelName"
        :channel-thumbnail="channelThumbnail"
        :can-fallback-to-invidious="canFallbackToInvidious"
        :get-invidious-comment-replies="getInvidiousCommentReplies"
        :video-id="videoId"
        @delete="removeReply(reply)"
      />
    </div>
    <button
      v-if="showReplies || hasReplies"
      class="tonalButton commentMoreReplies"
      type="button"
      :disabled="repliesLoading"
      :aria-expanded="showReplies"
      @click="toggleCommentReplies"
    >
      <img
        v-if="comment.hasOwnerReplied"
        class="ownerReplied"
        :src="channelThumbnail"
        :alt="channelName"
        :title="channelName"
      >
      {{ toggleCommentRepliesText }}
      <FontAwesomeIcon :icon="['fas', showReplies ? 'angle-up' : 'angle-down']" />
    </button>
    <div
      v-if="showReplies"
      class="commentReplies"
    >
      <FtComment
        v-for="(reply, replyIndex) in otherReplies"
        :id="id + '-' + replyIndex"
        :key="reply.id"
        :comment="reply"
        :channel-name="channelName"
        :channel-thumbnail="channelThumbnail"
        :autoload-this-reply-level="!!reply.replyLevel && !autoloadThisReplyLevel"
        :can-fallback-to-invidious="canFallbackToInvidious"
        :get-invidious-comment-replies="getInvidiousCommentReplies"
        :video-id="videoId"
        @delete="removeReply(reply)"
        @timestamp-event="onTimestamp"
      />
      <div
        v-if="replyToken && !repliesLoading"
        class="showMoreReplies"
        role="button"
        tabindex="0"
        @click="getCommentReplies"
        @keydown.enter.space.prevent="getCommentReplies"
      >
        <span>{{ t('Comments.Show More Replies') }}</span>
      </div>
      <div
        v-else-if="replyToken && repliesLoading"
        class="loadingMoreReplies"
        tabindex="0"
      >
        <span>{{ $t("Comments.Loading replies") }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'

import CommentComposer from '../CommentComposer/CommentComposer.vue'
import FtIconButton from '../FtIconButton/FtIconButton.vue'
import FtPrompt from '../FtPrompt/FtPrompt.vue'
import FtTimestampCatcher from '../FtTimestampCatcher.vue'

import store from '../../store/index'

import { copyToClipboard, formatNumber, isNumberRounded, showToast } from '../../helpers/utils'
import { deleteComment } from '../../helpers/api/account'
import { parseLocalComment } from '../../helpers/api/local'

const { t } = useI18n()

/**
 * @import { ComputedRef, PropType, ShallowRef } from 'vue'
 *
 * @import { InvidiousComment } from '../../helpers/api/invidious')
 * @import { LocalComment } from '../../helpers/api/local'
 *
 * @typedef {InvidiousComment | LocalComment} Comment
 * @exports Comment
 */
const props = defineProps({
  id: {
    type: String,
    required: true
  },
  comment: {
    /** @type {PropType<Comment>} */
    type: Object,
    required: true
  },
  channelName: {
    type: String,
    required: true
  },
  channelThumbnail: {
    type: String,
    required: true
  },
  autoloadThisReplyLevel: {
    type: Boolean,
    default: false
  },
  getInvidiousCommentReplies: {
    /** @type {PropType<(replyToken: string) => Promise<{commentData: InvidiousComment[], continuation?: string} | null>>} */
    type: Function,
    required: true
  },
  canFallbackToInvidious: {
    type: Boolean,
    required: true
  },
  /** Empty: no replies can be written, as under a community post */
  videoId: {
    type: String,
    default: ''
  }
})

const formattedLikeCount = computed(() => {
  const likes = props.comment.likes
  return likes && isNumberRounded(likes) ? formatNumber(likes, { notation: 'compact' }) : likes || ''
})

const emit = defineEmits(['timestamp-event', 'delete'])
/**
 * @param {number} timestamp
 */
function onTimestamp(timestamp) {
  emit('timestamp-event', timestamp)
}

const showReplies = ref(false)
const repliesLoading = ref(false)
const replyToken = shallowRef(props.comment.replyToken)
/** @type {ShallowRef<Comment[]>} */
const replies = shallowRef([])

/** @type {ComputedRef<boolean>} */
const hideCommentLikes = computed(() => {
  return store.getters.getHideCommentLikes
})

/** @type {ComputedRef<boolean>} */
const hideCommentPhotos = computed(() => {
  return store.getters.getHideCommentPhotos
})

const enableChannelLinks = computed(() => !store.getters.getDisableChannelLinks)

/** @type {ComputedRef<Set<string>>} */
const subscribedChannelIds = computed(() => {
  return store.getters.getActiveProfile.subscriptions.reduce((set, channel) => {
    return set.add(channel.id)
  }, new Set())
})

/**
 * @param {string} channelId
 */
function isSubscribedToChannel(channelId) {
  return subscribedChannelIds.value.has(channelId)
}

const toggleCommentRepliesText = computed(() => {
  if (repliesLoading.value) { return t('Comments.Loading replies') }

  const count = props.comment.numReplies
  if (count == null) { return t('Comments.Show Replies') }

  return t('App.Replies count', {
    count: isNumberRounded(count) ? formatNumber(count, { notation: 'compact' }) : count
  }, count)
})

const isReplying = ref(false)

/** Written now. They stay apart, as the list of YouTube may not be loaded yet or may have them too */
/** @type {ShallowRef<Comment[]>} */
const ownReplies = shallowRef([])

/** @param {Comment} reply */
function addReply(reply) {
  ownReplies.value = [...ownReplies.value, reply]
}

/** @param {Comment} reply */
function removeReply(reply) {
  const isOther = ({ id }) => id !== reply.id
  ownReplies.value = ownReplies.value.filter(isOther)
  replies.value = replies.value.filter(isOther)
}

const otherReplies = computed(() => replies.value.filter(({ id }) => !ownReplies.value.some(own => own.id === id)))

const isOwn = computed(() => {
  const { signedIn, handle } = store.getters.getAccount
  return signedIn && (props.comment.isOwn || (!!handle && props.comment.author.toLowerCase() === handle.toLowerCase()))
})

const showDeletePrompt = ref(false)

/** @param {'delete' | 'cancel' | null} option */
async function handleDeletePrompt(option) {
  showDeletePrompt.value = false
  if (option !== 'delete') { return }

  try {
    await deleteComment(props.videoId, props.comment.id)
    showToast(t('App.Comment deleted'))
    emit('delete')
  } catch (error) {
    console.error(error)
    showToast(t('App.Account error'))
  }
}

const hasReplies = computed(() => {
  return props.comment.hasReplyToken || props.comment.numReplies > 0
})

onMounted(() => {
  if (!props.autoloadThisReplyLevel || !hasReplies.value) return
  toggleCommentReplies()
})

function toggleCommentReplies() {
  if (showReplies.value || replies.value.length > 0) {
    showReplies.value = !showReplies.value
  } else {
    getCommentReplies()
  }
}

async function getCommentReplies() {
  if (repliesLoading.value) return

  repliesLoading.value = true

  if (!process.env.SUPPORTS_LOCAL_API || props.comment.dataType === 'invidious') {
    await getCommentRepliesInvidious()
  } else {
    await getCommentRepliesLocal()
  }

  repliesLoading.value = false
}

async function getCommentRepliesLocal() {
  try {
    let commentThread = /** @type {LocalComment['replyToken']} */ (replyToken.value)
    if (commentThread == null) return

    /**
     * @typedef {Awaited<ReturnType<
     *   NonNullable<typeof commentThread>['getContinuation']
     * >>} CommentsContinuation
     */
    /**
     * @param {NonNullable<typeof commentThread>} _
     * @return {_ is CommentsContinuation}
     */
    function isContinuation(_) {
      return replies.value.length > 0
    }

    /** @param {CommentsContinuation['replies']} subThreads */
    function processReplies(subThreads) {
      return subThreads.reduce((replies, subThread) => {
        return subThread.comment ? replies.concat(parseLocalComment(subThread.comment, subThread)) : replies
      }, /** @type {LocalComment[]} */ ([]))
    }

    if (isContinuation(commentThread)) {
      commentThread = await commentThread.getContinuation()
      replies.value = replies.value.concat(processReplies(commentThread.replies))
    } else {
      if (!commentThread.is_prepopulated) {
        await commentThread.getReplies()
      }
      replies.value = commentThread.replies ? processReplies(commentThread.replies) : []
    }

    if (commentThread.has_continuation) {
      replyToken.value = commentThread
    } else {
      replyToken.value = null
    }

    showReplies.value = true
  } catch (err) {
    console.error(err)
    const errorMessage = t('Local API Error (Click to copy)')
    showToast(`${errorMessage}: ${err}`, 10000, () => {
      copyToClipboard(err)
    })
    if (props.canFallbackToInvidious) {
      showToast(t('Falling back to Invidious API'))
      await getCommentRepliesInvidious()
    }
  }
}

async function getCommentRepliesInvidious() {
  const fetchReplies = await props.getInvidiousCommentReplies(replyToken.value)
  if (!fetchReplies) return

  const { commentData, continuation } = fetchReplies
  replies.value = replies.value.concat(commentData)
  showReplies.value = true
  replyToken.value = continuation ?? ''
}

</script>

<style scoped src="./FtComment.css" />
