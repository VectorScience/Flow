import { useReaderLocale } from './hooks/useReaderLocale'

const en = {
  unavailable: 'Cloud sync is unavailable in this version of Flow.',
  email: 'Email address',
  password: 'Password',
  passwordSignIn: 'Sign in',
  usePassword: 'Use a password',
  passwordHelp:
    'Need a password? Sign in with an email link in Flow on the web, then set a password in Settings → Sync.',
  passwordError:
    'Could not sign in. Check your email address and password, then try again.',
  appPassword: 'New password for signing in to the app',
  savePassword: 'Save password',
  passwordSaved: 'Password saved. You can now use it to sign in to the app.',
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
  unavailable: '当前版本的 Flow 尚未配置云同步。',
  email: '邮箱',
  password: '密码',
  passwordSignIn: '登录',
  usePassword: '使用密码登录',
  passwordHelp:
    '需要设置或重设密码？先用邮件链接登录 Flow 网页版，再到「设置 → 同步」保存新密码。',
  passwordError: '登录失败。请核对邮箱和密码后重试。',
  appPassword: '用于登录 App 的新密码',
  savePassword: '保存密码',
  passwordSaved: '密码已保存。现在可以用它登录 App。',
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
  unavailable: 'このバージョンの Flow ではクラウド同期が設定されていません。',
  email: 'メールアドレス',
  password: 'パスワード',
  passwordSignIn: 'ログイン',
  usePassword: 'パスワードでログイン',
  passwordHelp:
    'パスワードが必要ですか？ブラウザー版の Flow にメールのリンクでログインし、「設定 → 同期」で設定してください。',
  passwordError:
    'ログインできませんでした。メールアドレスとパスワードを確認してください。',
  appPassword: 'アプリにログインするための新しいパスワード',
  savePassword: 'パスワードを保存',
  passwordSaved: 'パスワードを保存しました。アプリへのログインに使用できます。',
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
    'Die Cloud-Synchronisierung ist in dieser Version von Flow nicht eingerichtet.',
  email: 'E-Mail-Adresse',
  password: 'Passwort',
  passwordSignIn: 'Anmelden',
  usePassword: 'Mit Passwort anmelden',
  passwordHelp:
    'Du brauchst ein Passwort? Melde dich im Browser per E-Mail-Link bei Flow an. Lege dann unter „Einstellungen → Synchronisierung“ ein Passwort fest.',
  passwordError:
    'Die Anmeldung ist fehlgeschlagen. Prüfe deine E-Mail-Adresse und dein Passwort.',
  appPassword: 'Neues Passwort für die Anmeldung in der App',
  savePassword: 'Passwort speichern',
  passwordSaved:
    'Passwort gespeichert. Du kannst dich jetzt damit in der App anmelden.',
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
