import { defineConfig, loadEnv } from 'vite';

// A CSP entra só no build: o servidor de desenvolvimento precisa injetar estilos.
function politicaDeSeguranca(supabaseUrl) {
  return {
    name: 'politica-de-seguranca',
    apply: 'build',
    transformIndexHtml: () => [{
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; "
          + `form-action 'self'; connect-src 'self' ${new URL(supabaseUrl).origin}`,
      },
    }],
  };
}

export default defineConfig(({ mode, command }) => {
  const url = loadEnv(mode, process.cwd()).VITE_SUPABASE_URL;
  if (command === 'build' && !url) throw new Error('Defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY.');
  return {
    base: './',
    plugins: url ? [politicaDeSeguranca(url)] : [],
    build: { assetsInlineLimit: 0 },
    server: { port: 5173, strictPort: true, host: '127.0.0.1' },
  };
});
