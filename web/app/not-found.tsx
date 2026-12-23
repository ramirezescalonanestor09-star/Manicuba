import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-[70vh] max-w-md place-items-center px-6 text-center">
      <div>
        <h1 className="font-display text-3xl font-bold">No encontramos esa pagina</h1>
        <p className="mt-2 text-fg-soft">
          Puede que el enlace este incompleto o que ya no exista. Pidele a tu manicuri que te lo
          envie de nuevo.
        </p>
        <Link href="/" className="btn-primary mt-6">
          Ir al inicio
        </Link>
      </div>
    </main>
  );
}
