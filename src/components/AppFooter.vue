<script setup lang="ts">
import { formatNyDateTime } from '../dates'
import ThemeToggle from './ThemeToggle.vue'

const lastUpdated = __BUILD_TIME__
const lastUpdatedLabel = formatNyDateTime(lastUpdated)
</script>

<template>
  <footer class="app-footer">
    <div class="container footer-content">
      <div class="footer-copy">
        <p class="footer-sign">🌆 Made with civic pride
          <span class="footer-byline">by <a href="https://bsky.app/profile/embeaken.bsky.social" target="_blank" rel="noopener">ilya</a></span>
        </p>
        <p>
          This is an unofficial fan site. Content is sourced from the
          <a href="https://www.gatewayprogram.org/" target="_blank" rel="noopener">Gateway Development Commission</a>'s website and social channels.
          <a href="https://github.com/embeaken/gateway-tracker" target="_blank" rel="noopener">Source on GitHub</a>.
        </p>
        <p class="footer-updated">
          Last updated <time :datetime="lastUpdated">{{ lastUpdatedLabel }}</time>
        </p>
      </div>
      <ThemeToggle />
    </div>
  </footer>
</template>

<style scoped>
.app-footer {
  margin-top: var(--spacing-2xl);
  padding: var(--spacing-xl) 0;
  background-color: var(--color-chrome);
  border-top: 3px solid var(--color-accent);
}

.app-footer .footer-sign {
  font-family: var(--font-family-display);
  font-size: 21px;
  font-weight: var(--font-weight-semibold);
  color: white;
  margin-bottom: 4px;
}

.app-footer .footer-byline {
  margin-left: 4px;
  font-family: var(--font-family-base);
  font-size: 13px;
  font-weight: normal;
  color: rgba(255, 255, 255, 0.6);
}

.app-footer :deep(.theme-toggle) {
  color: rgba(255, 255, 255, 0.7);
  border-color: rgba(255, 255, 255, 0.2);
}

.footer-content {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--spacing-sm);
}

.app-footer p {
  font-size: 14px;
  color: rgba(255, 255, 255, 0.6);
  margin: 0;
}

.app-footer .footer-updated {
  margin-top: 6px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
}

.app-footer a,
.app-footer a:visited {
  color: white;
  font-weight: var(--font-weight-medium);
}

.app-footer a:hover {
  color: white;
  text-decoration: underline;
}

@media (max-width: 768px) {
  .app-footer {
    margin-top: var(--spacing-sm);
    padding: var(--spacing-md) 0;
  }
}
</style>
