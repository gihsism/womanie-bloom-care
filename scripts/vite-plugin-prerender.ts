// `vite build` step: pre-render the public pages (src/lib/prerender.ts) to
// static HTML that the browser then hydrates.
//
// Runs inside the client build, before the PWA plugin writes the service
// worker, so the pre-rendered pages and app.html are in its precache list
// with their own revisions (a stale copy can't outlive a deploy).
//
//   1. a separate SSR build of src/entry-prerender.tsx into a temp folder;
//   2. each route rendered with it and written into the built index.html;
//   3. index.html (the shell) kept as app.html, the landing page becomes
//      index.html, the others <route>.html.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, type Plugin, type PluginOption } from 'vite';

interface PrerenderModule {
  PRERENDER_ROUTES: readonly string[];
  APP_SHELL_FILE: string;
  htmlFileFor(route: string): string;
  buildPrerenderedPage(template: string, route: string, appHtml: string): string;
  render(url: string): Promise<string>;
}

export function prerenderPublicPages(opts: { root: string; ssrPlugins: PluginOption[] }): Plugin[] {
  let skip = false;
  const preview: Plugin = {
    name: 'womanie:prerender-preview-routing',
    // `vite preview` (e2e-local) answers like vercel.json: "/" and the
    // pre-rendered pages get their own file, every other page the app shell.
    configurePreviewServer(server) {
      const outDir = path.resolve(server.config.root, server.config.build.outDir);
      server.middlewares.use((req, _res, next) => {
        const url = req.url ?? '/';
        const pathname = url.split('?')[0];
        const isPage = req.method === 'GET' && !pathname.startsWith('/api/') && !path.extname(pathname);
        if (isPage && pathname !== '/' && !fs.existsSync(path.join(outDir, `${pathname}.html`))) {
          req.url = '/app.html' + url.slice(pathname.length);
        }
        next();
      });
    },
  };
  const prerender: Plugin = {
    name: 'womanie:prerender-public-pages',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      skip = Boolean(config.build.ssr);
    },
    async generateBundle(_options, bundle) {
      if (skip) return;
      const shell = bundle['index.html'];
      if (!shell || shell.type !== 'asset') throw new Error('prerender: index.html missing from the build');
      const template = String(shell.source);

      const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'womanie-prerender-'));
      try {
        await build({
          configFile: false,
          root: opts.root,
          logLevel: 'warn',
          mode: 'production',
          plugins: opts.ssrPlugins,
          resolve: { alias: { '@': path.resolve(opts.root, 'src') } },
          // Bundle the libraries too: one self-contained file, no reliance
          // on how each package exposes itself to plain Node.
          ssr: { noExternal: true },
          build: {
            ssr: path.resolve(opts.root, 'src/entry-prerender.tsx'),
            outDir,
            emptyOutDir: true,
            minify: false,
            rollupOptions: { output: { format: 'es', entryFileNames: 'entry-prerender.mjs' } },
          },
        });
        const mod = (await import(pathToFileURL(path.join(outDir, 'entry-prerender.mjs')).href)) as PrerenderModule;

        this.emitFile({ type: 'asset', fileName: mod.APP_SHELL_FILE, source: template });
        for (const route of mod.PRERENDER_ROUTES) {
          const page = mod.buildPrerenderedPage(template, route, await mod.render(route));
          const fileName = mod.htmlFileFor(route);
          if (fileName === 'index.html') shell.source = page;
          else this.emitFile({ type: 'asset', fileName, source: page });
        }
        this.info(`pre-rendered ${mod.PRERENDER_ROUTES.length} public pages; app shell kept as ${mod.APP_SHELL_FILE}`);
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
    },
  };
  return [preview, prerender];
}
