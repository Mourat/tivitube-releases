<template>
  <Feed :id="id">
    <template #default="{ channel }">
      <header
        v-if="channel"
        class="channel"
      >
        <img
          v-if="channel.banner"
          class="banner"
          :src="channel.banner"
          alt=""
        >
        <img
          class="avatar"
          :src="channel.thumbnail"
          alt=""
        >
        <div class="about">
          <h1 dir="auto">
            {{ channel.name }}
          </h1>
          <p>{{ channel.details }}</p>
          <div data-row>
            <SubscribeButton :channel="{ id, name: channel.name, thumbnail: channel.thumbnail }" />
          </div>
        </div>
      </header>
    </template>
  </Feed>
</template>

<script setup>
import Feed from './Feed.vue'
import SubscribeButton from './SubscribeButton.vue'

defineProps({
  id: {
    type: String,
    required: true
  },
  tab: {
    type: String,
    default: ''
  }
})
</script>

<style scoped>
.channel {
  align-items: center;
  display: flex;
  gap: 4.8rem;
  margin-block: 10rem 6rem;
}

.banner {
  block-size: 38rem;
  inline-size: 100vw;
  inset: 0 auto auto 0;
  mask-image: linear-gradient(#000 30%, transparent);
  object-fit: cover;
  opacity: 0.6;
  position: absolute;
  z-index: -1;
}

.avatar {
  block-size: 21.6rem;
  border-radius: 50%;
  inline-size: 21.6rem;
}

h1 {
  font: 700 5.6rem/6.4rem Roboto, sans-serif;
  margin: 0;
}

p {
  color: #aaa;
  font: 400 2.8rem/3.8rem Roboto, sans-serif;
  margin: 1.2rem 0 2.8rem;
}
</style>
