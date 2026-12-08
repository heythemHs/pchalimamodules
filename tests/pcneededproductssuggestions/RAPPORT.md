# Rapport de test : pcneededproductssuggestions 1.0.0

Date : 8 décembre 2026. Tests de bout en bout réels (navigateur Chromium piloté par Playwright) sur des boutiques PrestaShop en conteneurs Docker, avec les données de démo.

## Environnements testés

| PrestaShop | PHP | Thème | Boutique simple | Multiboutique (2 boutiques) |
|---|---|---|---|---|
| 1.7.8.11 | 7.4 | Classic | OK | OK (38/38) |
| 8.2.3 | 8.1 | Classic | OK | OK (38/38) |
| 9.2.1 | 8.4 | Hummingbird | OK | OK (38/38) |

Lint PHP (`php -l`) sans erreur sur PHP 7.1, 7.2, 7.4, 8.0, 8.1, 8.2, 8.3 et 8.4.

## Ce qui a été vérifié (sur les 3 versions)

**Installation**
- Installation, désinstallation et réinstallation : 3 tables créées puis supprimées, 11 clés de configuration, onglet Catalogue > Produits nécessaires, 11 hooks. Rien ne reste après la désinstallation.

**Back-office**
- Liste des règles : affichage, filtre par produit, activation et désactivation, colonne Boutiques en multiboutique.
- Création de règles : recherche AJAX de produits, chargement AJAX des déclinaisons, ratio décimal saisi « 1,5 », mode fixe, règle sur une seule déclinaison, note.
- Validations : doublon refusé ; produit identique et ratio 0 refusés, avec les deux messages.
- Réglages : enregistrement ; valeur invalide refusée (max 99) ; page d'aide.
- Sécurité AJAX : GET refusé (405) ; aucun résultat sans jeton.
- Section « Produits nécessaires » de la fiche produit : hook `displayAdminProductsExtra` rendu sans erreur, liens d'édition valides.

**Front-office**
- Bloc affiché sur la fiche produit, CSS et JS chargés (y compris avec CCC sur PS 9).
- Quantité suggérée : 1 × 1,5 = 2. Elle suit le champ quantité (3 × 1,5 = 5). Une règle fixe reste à 2.
- Une règle liée à une déclinaison (S/Noir) n'apparaît que sur cette déclinaison.
- « Ajouter au panier » ajoute le produit nécessaire.
- « Ajouter avec ce produit » ajoute le produit principal et le produit nécessaire en même temps.
- Rappel panier : vide quand tout est couvert. Il affiche « Quantité manquante : 3 » quand il manque des produits. L'ajout depuis le rappel fonctionne et le rappel se rafraîchit puis disparaît.
- Aucune erreur PHP. Aucune erreur JS sur Classic.

**Multiboutique**
- Une règle créée avant la boutique 2 n'apparaît pas dans la boutique 2.
- L'association d'une règle aux deux boutiques fonctionne. Une règle « boutique 2 seulement » n'apparaît pas dans la boutique 1.
- En contexte boutique 2, la liste ne montre que les règles de cette boutique.
- Réglages par boutique : un titre modifié en contexte boutique 2 ne change pas la boutique 1, et le front affiche le bon titre dans chaque boutique.

**Intégrité des données**
- Suppression du produit nécessaire et suppression de la déclinaison nécessaire : les règles concernées sont supprimées, sans association orpheline, et les positions sont renumérotées.
- Duplication de produit depuis le BO (1.7, 8 et 9) : la règle est copiée avec ses boutiques et sa note. La règle liée à une déclinaison n'est pas copiée, comme le prévoit le code.

## Points relevés dans le module (mineurs, aucun bloquant)

1. **Hummingbird (PS 9) : erreur console `Last blockcart opener not found.`** Elle apparaît quand on ferme la modale panier ouverte par le bouton « Ajouter au panier » du module. Le thème cherche le bouton qui a ouvert la modale pour lui rendre le focus. Comme c'est le bouton du module, il ne le trouve pas. Conséquences : le focus clavier n'est pas restitué (accessibilité) et une erreur est écrite en console. Le panier n'est pas affecté. Piste : n'émettre `linkAction: 'add-to-cart'` que sur Classic, ou utiliser `refresh` avec le message du module.
2. **Statistiques de l'en-tête BO** (`PcnpsRepository::getStats()`) : elles comptent les règles de toutes les boutiques, même en contexte d'une seule boutique. C'est seulement de l'affichage.
3. **Compatibilité annoncée incohérente** : l'en-tête de `pcneededproductssuggestions.php` indique « PrestaShop 1.7.0 à 9.x », alors que `ps_versions_compliancy` impose au minimum 1.7.7.0. Le code de compatibilité 1.7.0 (`displayProductButtons`) ne sert donc jamais.

## Problèmes d'environnement rencontrés (pas le module)

Ces problèmes viennent du conteneur sans accès Internet :
- Packs de langue non téléchargeables : j'ai fourni des packs vides avant l'installation.
- Aucune règle de taxe créée, ce qui faisait échouer la duplication de produit dans le cœur : j'en ai créé une.
- Sur PS 9, le module `ps_mbo` cassait toutes les pages de configuration de module, y compris celles des modules natifs : je l'ai désactivé.

## Non couvert

- PS 1.7.7.x, 8.0, 8.1, 9.0 et 9.1 ; Classic sur PS 9 ; PHP 7.1 à 7.3 à l'exécution (lint seulement).
- Traductions françaises et plusieurs langues : l'installation s'est faite hors ligne, en anglais seulement.
- Mode catalogue, masquage des produits en rupture, disposition grille, couleur d'accent, position `displayFooterProduct` et hook personnalisé, glisser-déposer des positions, actions groupées.

## Rejouer les tests

Les scripts sont dans `scripts/` :
- `run_container.sh` et `pre-install-*.sh` : lancent une boutique en Docker.
- `multishop.php` : crée la boutique 2.
- `bo_fo.js` : scénario Playwright, phases `single`, `fo` et `multi`.
- `dup.js` et `dup17.js` : duplication de produit.
- `hooks.php`, `tabhook.php` : hooks de suppression et section de la fiche produit.

Exemple :

```bash
ADMIN_DIR=admin-dev node scripts/bo_fo.js ps9 http://localhost:8009 "{}" multi http://localhost:8009/shop2
```
