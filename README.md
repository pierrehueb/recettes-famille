# Les recettes de notre famille

Application familiale privée pour conserver, transmettre et enrichir les recettes de la famille.

## Fonctionnalités

- recettes familiales et recettes originales de Mamie
- conservation des manuscrits originaux
- variantes et évolution des recettes au fil des générations
- photos, commentaires et souvenirs
- favoris
- gestion des membres et des rôles
- invitations privées
- interface adaptée au mobile

## Stack

- React + Vite
- Supabase (Auth, PostgreSQL, Storage)
- Vercel

## Développement local

Créer un fichier `.env` à partir de `.env.example`, puis :

```bash
npm install
npm run dev
```

Les variables Supabase sont nécessaires pour utiliser l'application.

## Structure

- `src/App.jsx` : application et pages principales
- `src/components/` : écrans fonctionnels spécialisés
- `src/lib/` : accès Supabase et logique partagée
- `api/` : fonctions serveur Vercel


## Import intelligent (photos et PDF)

- Ajoutez de 1 à 5 photos JPG, PNG ou WebP (20 Mo par fichier), ou importez un PDF (50 Mo, 30 pages maximum, jusqu’à 5 pages sélectionnées).
- Organisez et recadrez les pages individuellement, puis analysez-les ensemble. Le modèle reconstitue une seule recette et propose l’illustration avec son index d’image.
- L’analyse envoie des copies JPEG optimisées dans une seule requête JSON (4 Mo maximum). Les originaux sélectionnés sont conservés sans transformation dans R2 lors de l’enregistrement ; un PDF est conservé comme un seul document complet.
- La table Supabase `media` existante conserve une ligne par original, avec sa position et le chemin `r2:`. Aucun changement de schéma ni nouvelle variable d’environnement.
- Pour toute erreur d’envoi d’un original, la recette enregistrée est conservée et les fichiers manquants sont signalés pour ajout manuel.

Vérifications locales : `npm test` (API simulée, ordre, limites, autorisations, illustration) et `npm run build`.
