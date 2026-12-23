'use client';

/** Fallo inesperado al cargar una pantalla: mensaje claro y un boton para reintentar. */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto grid min-h-[70vh] max-w-md place-items-center px-6 text-center">
      <div>
        <h1 className="font-display text-3xl font-bold">No se pudo cargar</h1>
        <p className="mt-2 text-fg-soft">
          Suele ser la conexion. Revisa que tengas datos o wifi y vuelve a intentarlo.
        </p>
        <button className="btn-primary mt-6" onClick={() => reset()}>
          Reintentar
        </button>
      </div>
    </main>
  );
}
