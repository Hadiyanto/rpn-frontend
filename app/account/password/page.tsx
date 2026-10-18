'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LuEye, LuEyeOff, LuKeyRound, LuLock } from 'react-icons/lu';
import Sidebar from '@/components/Sidebar';
import PageHeader from '@/components/PageHeader';
import { useUserRole } from '@/hooks/useUserRole';
import { fetchJson } from '@/utils/fetchJson';
import { API_URL } from '@/utils/config';

// Same rule as the backend (MIN_PASSWORD_LENGTH in rpn-backend/src/utils/password.ts).
const MIN_PASSWORD_LENGTH = 10;

const inputClass = 'w-full pl-12 pr-12 h-12 bg-white border border-gray-200 rounded-xl text-primary text-sm focus:ring-2 focus:ring-primary/10 focus:border-primary outline-none transition-all placeholder:text-gray-400';

function PasswordField({ label, value, onChange, show, autoComplete }: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    show: boolean;
    autoComplete: string;
}) {
    return (
        <label className="flex flex-col gap-1.5">
            <span className="text-primary text-[10px] font-bold uppercase tracking-wider ml-1">{label}</span>
            <span className="relative group">
                <LuLock className="absolute left-4 top-1/2 -translate-y-1/2 text-primary/40 group-focus-within:text-primary transition-colors" />
                <input
                    className={inputClass}
                    type={show ? 'text' : 'password'}
                    autoComplete={autoComplete}
                    value={value}
                    onChange={e => onChange(e.target.value)}
                />
            </span>
        </label>
    );
}

/** Any logged-in user changes their own password (e.g. the generated one after an admin reset). */
export default function ChangePasswordPage() {
    const router = useRouter();
    const userRoleData = useUserRole();
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [current, setCurrent] = useState('');
    const [next, setNext] = useState('');
    const [confirm, setConfirm] = useState('');
    const [show, setShow] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        if (next.length < MIN_PASSWORD_LENGTH) return setError(`Password baru minimal ${MIN_PASSWORD_LENGTH} karakter`);
        if (next !== confirm) return setError('Konfirmasi password baru tidak sama');
        if (next === current) return setError('Password baru harus berbeda dari password lama');

        setSaving(true);
        try {
            await fetchJson(`${API_URL}/api/auth/change-password`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ current_password: current, new_password: next }),
            });
            setCurrent('');
            setNext('');
            setConfirm('');
            setDone(true);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal mengganti password');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="bg-brand-white font-display text-primary min-h-screen">
            <Sidebar
                open={sidebarOpen}
                onClose={() => setSidebarOpen(false)}
                allowedPages={userRoleData.allowedPages}
                userEmail={userRoleData.email}
                userRole={userRoleData.role}
            />
            <PageHeader title="Ganti Password" subtitle={userRoleData.email} icon={<LuKeyRound />} onMenu={() => setSidebarOpen(true)} />

            <div className="p-5 pb-24 max-w-md mx-auto">
                {done ? (
                    <div role="status" className="bg-white rounded-3xl p-5 shadow-xl border border-primary/5 space-y-4 text-center">
                        <p className="text-sm font-extrabold text-primary">Password berhasil diganti</p>
                        <p className="text-xs text-primary/60">Perangkat lain yang login dengan akun ini sudah otomatis logout.</p>
                        <button
                            type="button"
                            onClick={() => router.push('/orders')}
                            className="w-full h-12 bg-primary text-brand-yellow font-extrabold text-sm rounded-xl"
                        >
                            Kembali ke Orders
                        </button>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="bg-white rounded-3xl p-5 shadow-xl border border-primary/5 space-y-4">
                        <p className="text-xs text-primary/60">
                            Masukkan password saat ini (termasuk password dari admin setelah reset), lalu password baru pilihan Anda, minimal {MIN_PASSWORD_LENGTH} karakter.
                        </p>
                        <PasswordField label="Password saat ini" value={current} onChange={setCurrent} show={show} autoComplete="current-password" />
                        <PasswordField label="Password baru" value={next} onChange={setNext} show={show} autoComplete="new-password" />
                        <PasswordField label="Ulangi password baru" value={confirm} onChange={setConfirm} show={show} autoComplete="new-password" />

                        <button
                            type="button"
                            onClick={() => setShow(s => !s)}
                            className="flex items-center gap-2 text-xs font-bold text-primary/60 hover:text-primary"
                        >
                            {show ? <LuEyeOff /> : <LuEye />}
                            {show ? 'Sembunyikan password' : 'Tampilkan password'}
                        </button>

                        {error && <p role="alert" className="text-red-600 text-xs font-semibold">{error}</p>}

                        <button
                            type="submit"
                            disabled={saving || !current || !next || !confirm}
                            className="w-full h-12 bg-primary text-brand-yellow font-extrabold text-sm rounded-xl disabled:opacity-50"
                        >
                            {saving ? 'Menyimpan…' : 'Simpan password baru'}
                        </button>
                    </form>
                )}
            </div>
        </div>
    );
}
