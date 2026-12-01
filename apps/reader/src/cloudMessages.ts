import { useRouter } from 'next/router'

const en = {
  unavailable: 'Cloud sync is unavailable on this site.',
  email: 'Email address',
  signIn: 'Email me a sign-in link',
  sent: 'Check your email for the sign-in link.',
  signOut: 'Sign out',
  copyLocal: 'Copy this device’s local library to my account',
  copied: 'Local library copied. Flow will upload it in the background.',
  retry: 'Sync now',
  pending: 'Waiting to sync',
  syncing: 'Syncing your library…',
  synced: 'Library synced',
  offline: 'Offline. Changes are saved on this device.',
  error: 'Sync paused. Flow will retry automatically.',
  actionError: 'Could not complete the request. Please try again.',
  libraryError: 'Could not complete the library action. Please try again.',
  opening: 'Opening book…',
  fileError: 'Could not open the book. Reconnect and try again.',
  tryAgain: 'Try again',
}

const zh: typeof en = {
  unavailable: '此站点尚未配置云同步。',
  email: '邮箱',
  signIn: '发送登录链接',
  sent: '请打开邮件里的链接登录。',
  signOut: '退出登录',
  copyLocal: '把这台设备的本地书库复制到我的账号',
  copied: '本地书库已复制。Flow 会在后台上传。',
  retry: '立即同步',
  pending: '等待同步',
  syncing: '正在同步书库…',
  synced: '书库已同步',
  offline: '当前离线，改动已保存在这台设备。',
  error: '同步暂时失败，Flow 会自动重试。',
  actionError: '操作未完成，请重试。',
  libraryError: '书库操作未完成，请重试。',
  opening: '正在打开书籍…',
  fileError: '无法打开这本书。请联网后重试。',
  tryAgain: '重试',
}

const ja: typeof en = {
  unavailable: 'このサイトではクラウド同期が設定されていません。',
  email: 'メールアドレス',
  signIn: 'ログインリンクを送信',
  sent: 'メールに届いたリンクを開いてログインしてください。',
  signOut: 'ログアウト',
  copyLocal: 'この端末の本棚をアカウントにコピー',
  copied: '本棚をコピーしました。バックグラウンドでアップロードします。',
  retry: '今すぐ同期',
  pending: '同期待ち',
  syncing: '本棚を同期しています…',
  synced: '本棚を同期しました',
  offline: 'オフラインです。変更はこの端末に保存されています。',
  error: '同期できませんでした。自動で再試行します。',
  actionError: '操作を完了できませんでした。もう一度お試しください。',
  libraryError: '本棚の操作を完了できませんでした。もう一度お試しください。',
  opening: '本を開いています…',
  fileError: '本を開けませんでした。接続を確認して、もう一度お試しください。',
  tryAgain: '再試行',
}

const de: typeof en = {
  unavailable:
    'Die Cloud-Synchronisierung ist für diese Website nicht eingerichtet.',
  email: 'E-Mail-Adresse',
  signIn: 'Anmeldelink senden',
  sent: 'Öffne den Anmeldelink in deiner E-Mail.',
  signOut: 'Abmelden',
  copyLocal: 'Lokale Bibliothek in mein Konto kopieren',
  copied:
    'Die lokale Bibliothek wurde kopiert und wird im Hintergrund hochgeladen.',
  retry: 'Jetzt synchronisieren',
  pending: 'Wartet auf Synchronisierung',
  syncing: 'Bibliothek wird synchronisiert…',
  synced: 'Bibliothek synchronisiert',
  offline: 'Du bist offline. Änderungen sind auf diesem Gerät gespeichert.',
  error:
    'Die Synchronisierung ist fehlgeschlagen. Flow versucht es automatisch erneut.',
  actionError:
    'Der Vorgang konnte nicht abgeschlossen werden. Versuche es erneut.',
  libraryError: 'Die Bibliotheksaktion ist fehlgeschlagen. Versuche es erneut.',
  opening: 'Buch wird geöffnet…',
  fileError:
    'Das Buch konnte nicht geöffnet werden. Stelle die Verbindung wieder her und versuche es erneut.',
  tryAgain: 'Erneut versuchen',
}

const messages: Record<string, typeof en> = {
  'en-US': en,
  'zh-CN': zh,
  'ja-JP': ja,
  'de-DE': de,
}

export function useCloudMessages() {
  return messages[useRouter().locale ?? 'en-US'] ?? en
}
