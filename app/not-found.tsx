import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-h-[70vh] flex items-center justify-center p-4">
      <div className="text-center max-w-sm">
        <p className="text-5xl font-extrabold tracking-tight opacity-20">404</p>
        <h1 className="text-lg font-semibold mt-2">Halaman tidak ditemukan</h1>
        <p className="text-sm opacity-60 mt-1 mb-5">
          Alamat ini tidak tersedia, atau proyeknya sudah dihapus.
        </p>
        <Link href="/" className="btn btn-neutral btn-sm">
          Kembali ke dasbor
        </Link>
      </div>
    </main>
  );
}
