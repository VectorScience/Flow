const { createPrivateKey, createPublicKey, sign } = require('node:crypto')
const { readFileSync, writeFileSync } = require('node:fs')

const key = createPrivateKey(
  Buffer.from(process.env.FLOW_DESKTOP_UPDATE_SIGN_KEY, 'base64'),
)
if (key.asymmetricKeyType !== 'ed25519')
  throw new Error('An Ed25519 update key is required')

if (process.argv[2] === 'prepare') {
  writeFileSync(
    'update-key.pem',
    createPublicKey(key).export({ type: 'spki', format: 'pem' }),
  )
} else if (process.argv[2] === 'sign') {
  const filename =
    process.platform === 'darwin' ? 'dist/latest-mac.yml' : 'dist/latest.yml'
  const signature = sign(null, readFileSync(filename), key)
  writeFileSync(`${filename}.sig`, `${signature.toString('base64')}\n`)
} else {
  throw new Error('Expected prepare or sign')
}
