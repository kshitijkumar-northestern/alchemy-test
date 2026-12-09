import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.{js,jsx}'],
    environment: 'node',
    // Formatters use the runtime's default locale and time zone. Pin both so results don't
    // depend on the machine: the env reaches each worker process at startup (forks pool),
    // which is when ICU reads the locale. A zone behind UTC catches dates parsed as UTC.
    pool: 'forks',
    env: {
      LC_ALL: 'en_US.UTF-8',
      TZ: 'America/Los_Angeles',
      API_BASE_URL: '',
    },
  },
})
