<template>
  <nav
    class="sideNav"
    :class="{ expanded, onWatchPage }"
    v-bind="$attrs"
  >
    <SideNavPanel :open="expanded" />
  </nav>
  <Transition
    name="drawer"
    @enter="focusButton"
  >
    <div
      v-if="isDrawerOpen"
      class="navDrawer"
      @click.self="isDrawerOpen = false"
      @keydown.esc="isDrawerOpen = false"
    >
      <nav class="drawer">
        <MenuButton class="drawerHeader" />
        <SideNavPanel
          class="drawerPanel"
          open
        />
      </nav>
    </div>
  </Transition>
</template>

<script setup>
import { computed, watch } from 'vue'
import { useRoute } from 'vue-router'

import MenuButton from './MenuButton.vue'
import SideNavPanel from './SideNavPanel.vue'

import { isDrawerOpen, isMenuExpanded, isWatchPath } from './menu'

defineOptions({ inheritAttrs: false })

const route = useRoute()

const expanded = computed(isMenuExpanded)
const onWatchPage = computed(() => isWatchPath(route.path))

watch(() => route.fullPath, () => { isDrawerOpen.value = false })

/** @param {HTMLElement} element */
function focusButton(element) {
  element.querySelector('button').focus({ focusVisible: false })
}
</script>

<style scoped src="./SideNav.css" />
