import { useReaderLocale } from './hooks/useReaderLocale'

const en = {
  unavailable: 'Cloud sync is unavailable on this site.',
  email: 'Email address',
  signIn: 'Email me a sign-in link',
  sent: 'Check your email for the sign-in link.',
  signOut: 'Sign out',
  copyLocal: 'Copy this device’s local library to my account',
  copied: 'Library copied. Reading data will sync in the background.',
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
  uploadOriginal: 'Upload original',
  keepOriginalLocal: 'Remove cloud copy',
  originalPending: 'Original waiting to upload',
  originalInCloud: 'Original in cloud',
  originalLocal: 'Original on this device',
  originalNeeded: 'Original needed',
  missingOriginal: 'The original file is needed on this device.',
  chooseOriginal: 'Choose the original file',
  wrongOriginal: 'Could not attach this file. Choose the same edition.',
}

const zh: typeof en = {
  unavailable: '此站点尚未配置云同步。',
  email: '邮箱',
  signIn: '发送登录链接',
  sent: '请打开邮件里的链接登录。',
  signOut: '退出登录',
  copyLocal: '把这台设备的本地书库复制到我的账号',
  copied: '书库已复制，阅读数据会在后台同步。',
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
  uploadOriginal: '上传原件',
  keepOriginalLocal: '移除云端原件',
  originalPending: '原件待上传',
  originalInCloud: '原件已上云',
  originalLocal: '原件在本机',
  originalNeeded: '需要原件',
  missingOriginal: '请在这台设备上选择这本书的原件。',
  chooseOriginal: '选择原件',
  wrongOriginal: '无法关联这个文件，请选择同一版本的原件。',
}

const ja: typeof en = {
  unavailable: 'このサイトではクラウド同期が設定されていません。',
  email: 'メールアドレス',
  signIn: 'ログインリンクを送信',
  sent: 'メールに届いたリンクを開いてログインしてください。',
  signOut: 'ログアウト',
  copyLocal: 'この端末の本棚をアカウントにコピー',
  copied: '本棚をコピーしました。読書データはバックグラウンドで同期します。',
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
  uploadOriginal: '原本をアップロード',
  keepOriginalLocal: 'クラウドの原本を削除',
  originalPending: '原本のアップロード待ち',
  originalInCloud: '原本はクラウドに保存済み',
  originalLocal: '原本はこの端末に保存済み',
  originalNeeded: '原本が必要です',
  missingOriginal: 'この端末で元のファイルを選択してください。',
  chooseOriginal: '元のファイルを選択',
  wrongOriginal:
    'ファイルを関連付けられませんでした。同じ版を選択してください。',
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
    'Die Bibliothek wurde kopiert. Lesedaten werden im Hintergrund synchronisiert.',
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
  uploadOriginal: 'Original hochladen',
  keepOriginalLocal: 'Cloud-Kopie entfernen',
  originalPending: 'Original wartet auf Upload',
  originalInCloud: 'Original in der Cloud',
  originalLocal: 'Original auf diesem Gerät',
  originalNeeded: 'Original erforderlich',
  missingOriginal: 'Wähle auf diesem Gerät die ursprüngliche Datei aus.',
  chooseOriginal: 'Ursprüngliche Datei wählen',
  wrongOriginal:
    'Die Datei konnte nicht zugeordnet werden. Wähle dieselbe Ausgabe.',
}

const messages: Record<string, typeof en> = {
  'en-US': en,
  'zh-CN': zh,
  'ja-JP': ja,
  'de-DE': de,
}

export function useCloudMessages() {
  return messages[useReaderLocale().locale] ?? en
}
