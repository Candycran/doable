# Frontend boundaries

No feature implementation in Phase 00. Later phases will introduce shared theme,
components, domain rules, local vault/storage, outbox/sync, API and accessibility modules.
Keep business logic independent of React and browser APIs for Python/TypeScript parity.
Only the browser client may access IndexedDB and Web Crypto. Node is a build/test tool,
not a backend. Do not store private records or tokens in AsyncStorage/localStorage.

Approved art remains in the repository-root assets/ directory. Fonts are in
frontend/assets/fonts/. Import only approved runtime assets as features are built;
never publish docs/, design/, reference HTML, fixtures or original source illustrations
as part of the application. The current route intentionally renders nothing.
