# Passkeys : réglages Supabase

Supabase > **Authentication > Passkeys** : activer « Enable Passkey authentication », puis :

- Relying Party Display Name : `Idées Cadeaux`
- Relying Party ID : `christmaslist.netlify.app` (sans `https://` ni `/`)
- Relying Party Origins : `https://christmaslist.netlify.app`

Supabase préremplit ces champs avec la Site URL : bien les relire.

## Changer d'adresse un jour

Une passkey ne marche que sur son domaine. Pour passer à `cadeaux.christmaslist.fr`, changer en même temps
ces réglages et `PASSKEY_DOMAIN` dans `src/app/passkey.ts`. Les passkeys existantes ne marcheront plus :
chacun se connecte avec Google ou un code, puis en recrée une dans « Mon compte ».

## État

Fonction encore expérimentale chez Supabase : elle peut changer. Google et le code par mail restent disponibles.
