import { useCallback } from 'react';
import { useAuth } from '../context/AuthContext.jsx';

// Account-area copy only. The rest of the store keeps its English marketing copy;
// this dictionary covers the screens where a language switch is offered.
export const LOCALES = [
  { id: 'en', label: 'English' },
  { id: 'id', label: 'Bahasa Indonesia' },
];

const STRINGS = {
  en: {
    'account.overview': 'Overview',
    'account.purchases': 'Purchases',
    'account.secoin': 'SeCoin',
    'account.security': 'Security',
    'account.settings': 'Settings',
    'account.needHelp': 'Need help?',
    'account.support': 'Support & FAQ',
    'account.privacy': 'Privacy policy',
    'account.hello': 'Hello, {name}',
    'account.balance': 'SeCoin balance',
    'account.purchasesCount': 'Purchases',
    'account.lastPurchase': 'Last purchase',
    'account.topUp': 'Top up',
    'account.openLibrary': 'Open library',
    'account.browseCatalog': 'Browse catalog',
    'account.profile': 'Profile',
    'account.email': 'Email',
    'account.verification': 'Verification',
    'account.signOut': 'Sign out',
    'account.emailVerified': 'Email verified',
    'account.emailUnverified': 'Email not verified',
    'settings.title': 'Profile & preferences',
    'settings.displayName': 'Display name',
    'settings.username': 'Username',
    'settings.email': 'Email',
    'settings.emailHint': 'A confirmation link is sent to the new address. The old address keeps working until you confirm.',
    'settings.changeEmail': 'Change email',
    'settings.whatsapp': 'WhatsApp (optional)',
    'settings.language': 'Language',
    'settings.languageHint': 'Used for account emails and the account area.',
    'settings.theme': 'Theme',
    'settings.themeHint': 'Stored on your profile and in this browser.',
    'settings.save': 'Save profile',
    'settings.saving': 'Saving…',
    'settings.avatar': 'Avatar',
    'settings.avatarHint': 'JPG, PNG or WebP up to 2 MB. Resized in your browser before upload.',
    'settings.changeAvatar': 'Change avatar',
    'settings.uploading': 'Uploading…',
    'settings.removeAvatar': 'Remove',
    'settings.emailPending': 'Confirmation pending for {email}. Check that inbox.',
    'security.password': 'Password',
    'security.changePassword': 'Change password',
    'security.sessions': 'Active sessions',
    'security.sessionsHint': 'Every successful password check is recorded here.',
    'security.signOutEverywhere': 'Sign out all devices',
    'security.danger': 'Danger zone',
    'security.delete': 'Delete account',
    'security.deleteHint': 'Removes your profile, library and avatar. Remaining SeCoin cannot be recovered.',
  },
  id: {
    'account.overview': 'Ringkasan',
    'account.purchases': 'Pembelian',
    'account.secoin': 'SeCoin',
    'account.security': 'Keamanan',
    'account.settings': 'Pengaturan',
    'account.needHelp': 'Butuh bantuan?',
    'account.support': 'Bantuan & FAQ',
    'account.privacy': 'Kebijakan privasi',
    'account.hello': 'Halo, {name}',
    'account.balance': 'Saldo SeCoin',
    'account.purchasesCount': 'Pembelian',
    'account.lastPurchase': 'Pembelian terakhir',
    'account.topUp': 'Isi saldo',
    'account.openLibrary': 'Buka pustaka',
    'account.browseCatalog': 'Lihat katalog',
    'account.profile': 'Profil',
    'account.email': 'Email',
    'account.verification': 'Verifikasi',
    'account.signOut': 'Keluar',
    'account.emailVerified': 'Email terverifikasi',
    'account.emailUnverified': 'Email belum diverifikasi',
    'settings.title': 'Profil & preferensi',
    'settings.displayName': 'Nama tampilan',
    'settings.username': 'Nama pengguna',
    'settings.email': 'Email',
    'settings.emailHint': 'Tautan konfirmasi dikirim ke alamat baru. Alamat lama tetap berlaku sampai dikonfirmasi.',
    'settings.changeEmail': 'Ganti email',
    'settings.whatsapp': 'WhatsApp (opsional)',
    'settings.language': 'Bahasa',
    'settings.languageHint': 'Dipakai untuk email akun dan area akun.',
    'settings.theme': 'Tema',
    'settings.themeHint': 'Disimpan di profil dan di browser ini.',
    'settings.save': 'Simpan profil',
    'settings.saving': 'Menyimpan…',
    'settings.avatar': 'Foto profil',
    'settings.avatarHint': 'JPG, PNG, atau WebP maksimal 2 MB. Dikecilkan di browser sebelum diunggah.',
    'settings.changeAvatar': 'Ganti foto',
    'settings.uploading': 'Mengunggah…',
    'settings.removeAvatar': 'Hapus',
    'settings.emailPending': 'Menunggu konfirmasi untuk {email}. Cek kotak masuknya.',
    'security.password': 'Kata sandi',
    'security.changePassword': 'Ganti kata sandi',
    'security.sessions': 'Sesi aktif',
    'security.sessionsHint': 'Setiap verifikasi kata sandi yang berhasil dicatat di sini.',
    'security.signOutEverywhere': 'Keluar dari semua perangkat',
    'security.danger': 'Zona bahaya',
    'security.delete': 'Hapus akun',
    'security.deleteHint': 'Menghapus profil, pustaka, dan foto. Sisa SeCoin tidak bisa dikembalikan.',
  },
};

function format(template, params) {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(params?.[key] ?? ''));
}

export function translate(locale, key, params) {
  const table = STRINGS[locale] ?? STRINGS.en;
  return format(table[key] ?? STRINGS.en[key] ?? key, params);
}

export function useT() {
  const { locale } = useAuth();
  return useCallback((key, params) => translate(locale, key, params), [locale]);
}
