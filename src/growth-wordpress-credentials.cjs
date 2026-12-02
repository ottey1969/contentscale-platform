'use strict';

const {createCipheriv,createDecipheriv,randomBytes} = require('node:crypto');
const PREFIX = 'wpconnect:v1:';
const keyId = /^[A-Za-z0-9_-]{1,40}$/;

function createWordPressCredentialStore({keys,active,allowPlaintext = false} = {}) {
 const context = ({wp_url,wp_user}) => Buffer.from(JSON.stringify([wp_url,wp_user]));
 const key = id => {
  const encoded = keyId.test(id || '') && keys && Object.hasOwn(keys,id) && keys[id];
  if (typeof encoded !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(encoded)) {
   throw Error('WORDPRESS_CREDENTIAL_KEY_UNAVAILABLE');
  }
  return Buffer.from(encoded,'base64');
 };

 return {
  seal(password,connection) {
   if (typeof password !== 'string' || !password.trim() || password.length > 512) throw Error('WORDPRESS_CREDENTIAL_INVALID');
   const iv = randomBytes(12);
   const cipher = createCipheriv('aes-256-gcm',key(active),iv);
   cipher.setAAD(context(connection));
   const ciphertext = Buffer.concat([cipher.update(password,'utf8'),cipher.final()]);
   return PREFIX+[active,iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),ciphertext.toString('base64url')].join(':');
  },
  open(value,connection) {
   if (typeof value !== 'string' || !value) throw Error('WORDPRESS_CREDENTIAL_INVALID');
   if (!value.startsWith(PREFIX)) {
    if (allowPlaintext) return value;
    throw Error('WORDPRESS_CREDENTIAL_MIGRATION_REQUIRED');
   }
   const fields = value.slice(PREFIX.length).split(':');
   const [id,iv,tag,body] = fields;
   if (fields.length!==4 || !/^[\w-]{16}$/.test(iv) || !/^[\w-]{22}$/.test(tag) || !/^[\w-]{1,2731}$/.test(body)) {
    throw Error('WORDPRESS_CREDENTIAL_INVALID');
   }
   const decipher = createDecipheriv('aes-256-gcm',key(id),Buffer.from(iv,'base64url'));
   decipher.setAAD(context(connection));
   decipher.setAuthTag(Buffer.from(tag,'base64url'));
   return Buffer.concat([decipher.update(Buffer.from(body,'base64url')),decipher.final()]).toString('utf8');
  }
 };
}

function wordpressCredentialStore(env = process.env) {
 let keys;
 try { keys = JSON.parse(env.WP_CONNECT_CREDENTIAL_KEYS || '{}'); }
 catch { throw Error('WORDPRESS_CREDENTIAL_KEY_CONFIGURATION_INVALID'); }
 return createWordPressCredentialStore({
  keys,active:env.WP_CONNECT_ACTIVE_KEY,allowPlaintext:env.WP_CONNECT_ALLOW_PLAINTEXT === 'true'
 });
}

module.exports = {createWordPressCredentialStore,wordpressCredentialStore,PREFIX};
