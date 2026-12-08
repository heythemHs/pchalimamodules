#!/bin/bash
# PS 9 image: installer cannot rename admin/, use the admin-dev name it falls back to
cd /var/www/html && [ -d admin ] && mv admin admin-dev
exit 0
