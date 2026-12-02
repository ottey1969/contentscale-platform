'use strict';

const {wordpressCredentialStore,PREFIX} = require('../src/growth-wordpress-credentials.cjs');

async function migrateWordPressCredentials(pool, env = process.env) {
 const store = wordpressCredentialStore({...env,WP_CONNECT_ALLOW_PLAINTEXT:'true'});
 const currentPrefix = PREFIX+env.WP_CONNECT_ACTIVE_KEY+':';
 // Validate the destination key even when the database has no credentials.
 store.seal('configuration-check',{wp_url:'https://example.invalid/',wp_user:'validation'});
 const client = await pool.connect();
 let migrated = 0;
 let lastId = 0;
 try {
  for (;;) {
   await client.query('BEGIN');
   const {rows} = await client.query(`
    SELECT id,wp_url,wp_user,wp_app_password FROM content_profiles
    WHERE id > $1 AND NULLIF(BTRIM(wp_app_password),'') IS NOT NULL
      AND NOT starts_with(wp_app_password,$2)
    ORDER BY id LIMIT 100 FOR UPDATE
   `,[lastId,currentPrefix]);
   for (const row of rows) {
    try {
     const password = store.open(row.wp_app_password,row);
     await client.query('UPDATE content_profiles SET wp_app_password=$1 WHERE id=$2',[store.seal(password,row),row.id]);
    } catch {
     throw Error('WORDPRESS_CREDENTIAL_MIGRATION_FAILED_PROFILE_'+row.id);
    }
   }
   await client.query('COMMIT');
   migrated += rows.length;
   if (rows.length < 100) return migrated;
   lastId = rows.at(-1).id;
  }
 } catch (error) {
  await client.query('ROLLBACK').catch(()=>{});
  throw error;
 } finally {
  client.release();
 }
}

if (require.main === module) {
 const {Pool} = require('pg');
 if (!process.env.DATABASE_URL) {
  process.stderr.write('DATABASE_URL_REQUIRED\n');
  process.exitCode = 1;
 } else {
  const pool = new Pool({connectionString:process.env.DATABASE_URL});
  migrateWordPressCredentials(pool).then(count=>{
   process.stdout.write('WordPress credential rows migrated: '+count+'\n');
  }).catch(error=>{
   const message = /^WORDPRESS_[A-Z_]+\d*$/.test(error.message) ? error.message : 'WORDPRESS_CREDENTIAL_MIGRATION_FAILED';
   process.stderr.write(message+'\n');
   process.exitCode = 1;
  }).finally(()=>pool.end());
 }
}

module.exports = {migrateWordPressCredentials};
