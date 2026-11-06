import { createRootRoute, Outlet } from "@tanstack/react-router";

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: () => <h1>Page not found</h1>,
});

function RootLayout() {
  return (
    <main id="main">
      <Outlet />
    </main>
  );
}
