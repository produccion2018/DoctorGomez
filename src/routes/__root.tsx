import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  type ErrorComponentProps,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";


function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "HEGO · Centro de especialidades médicas — Medicina Interna, Cardiología y Nefrología" },
      {
        name: "description",
        content:
          "Clínica privada especializada en Medicina Interna, Cardiología y Nefrología. Citas en línea y atención personalizada.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.ico?v=4", sizes: "any" },
      { rel: "icon", href: "/favicon-32.png?v=4", type: "image/png", sizes: "32x32" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png?v=4" },
    ],
  }),

  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="es-CO">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

/** Avisa cuando se publicó una versión nueva de la página y ofrece actualizar con un toque. */
function useVersionNueva() {
  useEffect(() => {
    const actual = () => [...document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]')].map((x) => new URL(x.src).pathname).find((p) => /\/assets\/index-/.test(p));
    const inicial = actual();
    if (!inicial) return;
    let avisado = false;
    const revisar = async () => {
      if (avisado || document.visibilityState !== "visible") return;
      try {
        const html = await (await fetch(window.location.pathname, { cache: "no-store" })).text();
        const nueva = html.match(/\/assets\/index-[\w-]+\.js/)?.[0];
        if (nueva && nueva !== inicial) {
          avisado = true;
          toast("Hay una versión nueva de la página", { description: "Toque Actualizar para ver los últimos cambios.", duration: Infinity, action: { label: "Actualizar", onClick: () => window.location.reload() } });
        }
      } catch {
        /* sin conexión: se revisa después */
      }
    };
    const t = window.setInterval(() => void revisar(), 60_000);
    document.addEventListener("visibilitychange", revisar);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", revisar);
    };
  }, []);
}

/** Errores de la página en el navegador: se avisan al servidor (panel → Auditoría → Errores del sistema). */
function useAvisarErrores() {
  useEffect(() => {
    let enviados = 0;
    const avisar = (mensaje: string) => {
      if (!mensaje || enviados >= 5 || /ResizeObserver loop|Script error\.?$|chrome-extension:|moz-extension:/i.test(mensaje)) return;
      enviados++;
      void import("@/lib/servidor").then(({ reportarErrorCliente }) => reportarErrorCliente({ data: { mensaje, ruta: window.location.pathname } })).catch(() => undefined);
    };
    const onError = (e: ErrorEvent) => avisar(e.message || String(e.error ?? ""));
    const onRechazo = (e: PromiseRejectionEvent) => {
      const r = e.reason as Error | undefined;
      // Cortes de conexión del celular: no son errores de la página
      if (/Failed to fetch|NetworkError|Load failed|aborted/i.test(String(r?.message ?? r))) return;
      avisar(`Promesa sin manejar: ${r?.message ?? String(r)}`);
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRechazo);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRechazo);
    };
  }, []);
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  useVersionNueva();
  useAvisarErrores();

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <Outlet />
        <Toaster richColors position="top-right" />
      </ThemeProvider>
    </QueryClientProvider>
  );
}

