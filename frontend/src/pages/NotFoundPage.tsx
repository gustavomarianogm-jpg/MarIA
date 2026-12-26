import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <main className="flex-1 min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center bg-paper text-ink">
      <h1 className="font-display text-3xl font-bold">Página não encontrada</h1>
      <p className="text-ink/70 max-w-md">O endereço pode ter mudado ou estar incompleto.</p>
      <Link to="/" className="font-semibold text-rose underline">
        Voltar para o início
      </Link>
    </main>
  );
}
