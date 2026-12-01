import React from 'react';
import { FileSpreadsheet, Printer, BarChart3, ShieldCheck } from 'lucide-react';

interface SignInPanelProps {
  isReconnect?: boolean;
  userEmail?: string | null;
  isLoggingIn: boolean;
  errorMessage: string | null;
  onLogin: () => void;
  onLogout?: () => void;
}

export const GoogleSignInButton: React.FC<{
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}> = ({ onClick, disabled, label = 'Sign in with Google' }) => (
  <button type="button" onClick={onClick} disabled={disabled} className="gsi-material-button">
    <div className="gsi-material-button-state"></div>
    <div className="gsi-material-button-content-wrapper">
      <div className="gsi-material-button-icon">
        <svg
          version="1.1"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 48 48"
          style={{ display: 'block' }}
        >
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          ></path>
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          ></path>
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          ></path>
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          ></path>
          <path fill="none" d="M0 0h48v48H0z"></path>
        </svg>
      </div>
      <span className="gsi-material-button-contents">{label}</span>
      <span style={{ display: 'none' }}>{label}</span>
    </div>
  </button>
);

export const SignInPanel: React.FC<SignInPanelProps> = ({
  isReconnect = false,
  userEmail,
  isLoggingIn,
  errorMessage,
  onLogin,
  onLogout,
}) => {
  return (
    <div className="mx-auto max-w-5xl px-6 py-14">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-7">
          <p className="text-xs font-medium tracking-wide text-blue-700">
            Lampiran 1 · Skema Pemarkahan Penilaian Prestasi (PKK) Program Sijil
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl text-balance">
            Sistem Penilaian Kerja Kursus Digital & Pangkalan Data Google Sheets
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600">
            Urus penilaian calon secara sistematik dengan pengiraan markah automatik mengikut pemberat
            asal empat kriteria teras, sokongan tambah sub-modul, cetakan format asal Lampiran 1, eksport
            PDF konsisten, dan papan pemuka analisis.
          </p>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
                <FileSpreadsheet className="h-4 w-4 text-blue-700" />
                <span>Simpanan Google Sheets</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Setiap rekod calon dan senarai pelajar tersimpan selamat dalam akaun Google anda.
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
                <Printer className="h-4 w-4 text-blue-700" />
                <span>Cetakan & PDF Format Asal</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Susun atur A4 mengikut jadual asal Lampiran 1 dengan pemotongan keputusan automatik.
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
                <BarChart3 className="h-4 w-4 text-blue-700" />
                <span>Papan Pemuka Interaktif</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Pantau kadar Terampil, taburan skor, dan prestasi setiap bahagian secara visual.
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
                <ShieldCheck className="h-4 w-4 text-blue-700" />
                <span>Pemberat Asal Terkawal</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Proses kerja (51%), Hasil kerja (34%), Sikap (10%), dan Lisan (5%) sentiasa seimbang 100%.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-lg border border-slate-200 bg-white p-7">
            <h2 className="text-lg font-semibold text-slate-900">
              {isReconnect ? 'Sambung Semula Sesi Google Sheets' : 'Log Masuk Pegawai Penilai'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {isReconnect
                ? `Anda log masuk sebagai ${userEmail || 'pengguna Google'}. Sila sahkan sambungan Google untuk membolehkan capaian terus ke pangkalan data Google Sheets anda.`
                : 'Log masuk menggunakan akaun Google anda untuk mengakses borang penilaian, menyimpan rekod ke Google Sheets, dan melihat papan pemuka.'}
            </p>

            {errorMessage && (
              <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {errorMessage}
              </div>
            )}

            <div className="mt-6 flex flex-col gap-3">
              <GoogleSignInButton
                onClick={onLogin}
                disabled={isLoggingIn}
                label={
                  isLoggingIn
                    ? 'Menghubungkan...'
                    : isReconnect
                      ? 'Sambung Sesi Google'
                      : 'Sign in with Google'
                }
              />

              {isReconnect && onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="text-left text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  Log keluar atau tukar akaun Google lain
                </button>
              )}
            </div>

            <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">
              Token akses hanya disimpan dalam memori sementara sepanjang sesi aktif dan tidak disimpan
              dalam storan pelayar.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
