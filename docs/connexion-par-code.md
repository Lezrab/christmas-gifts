# Connexion par code reçu par mail : réglages Supabase

À faire **avant** la mise en ligne, sinon le mail contient un lien et pas de code,
et plus personne ne peut se connecter par mail (il n'y a plus de mot de passe). Google marche toujours.

## 1. Envoyer les mails de Supabase avec Resend

1. Resend > **API Keys** : créer une clé « Sending access » réservée à Supabase.
2. Supabase > **Authentication > Emails > SMTP Settings** : activer « Custom SMTP ».
   - Sender email : une adresse du domaine validé dans Resend ; Sender name : `Idées Cadeaux`
   - Host `smtp.resend.com`, port `465`, username `resend`, password : la clé créée à l'étape 1
3. Supabase > **Authentication > Rate Limits** : environ 30 mails par heure suffisent.
   Ces mails comptent dans le quota Resend, comme le récapitulatif quotidien.

## 2. Modèles de mail (Authentication > Emails > Templates)

Le même texte dans **Magic link** (compte existant) **et Confirm sign up** (nouveau compte). Sujet : `Ton code de connexion : {{ .Token }}`

```html
<p>Bonjour,</p>
<p>Voici ton code pour te connecter à Idées Cadeaux :</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
<p>Ne le donne à personne. Si tu n'as rien demandé, ignore ce mail.</p>
```

## 3. Durée du code (Authentication > Sign In / Providers > Email)

« Email OTP expiration » : 3600 secondes au plus.
« Email OTP length » : 6.

## 4. Essayer

1. Avec un compte existant : le code arrive, et on retrouve son profil.
2. Avec une adresse inconnue : le code arrive, puis le site propose de choisir un profil.
3. Sur l'iPhone et l'Android d'un proche, avec l'application installée.
