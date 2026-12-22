import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

// Tailwind provides shared utility styles for the frontend.
export default defineConfig({ plugins: [tailwindcss()] });
