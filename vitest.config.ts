import { defineConfig } from 'vitest/config';
export default defineConfig({ resolve: { alias: { '@': import.meta.dirname } }, test: { exclude: ['node_modules/**', '.next/**', 'demo/**'] } });
