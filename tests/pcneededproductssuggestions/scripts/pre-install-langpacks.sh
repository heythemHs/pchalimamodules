#!/bin/bash
# Offline install: provide empty language packs so the installer does not download them.
cd /var/www/html/translations || exit 0
tar czf en.gzip -T /dev/null
for loc in en-US; do
  for t in sf emails; do
    php -r '$z=new ZipArchive; $z->open($argv[1], ZipArchive::CREATE); $z->addFromString("index.php","<?php"); $z->close();' "$t-$loc.zip"
  done
done
chown -R www-data:www-data /var/www/html/translations
ls -la /var/www/html/translations
