#!/bin/bash
# usage: run.sh name port image
docker run -d --name $1 --network psnet -p $2:80 -v /tmp/claude-0/s/612858686915/scratchpad/pre:/tmp/pre-install-scripts:ro -v /tmp/claude-0/s/612858686915/scratchpad/mod:/mnt/mod:ro  -e PS_INSTALL_AUTO=1 -e DB_SERVER=db -e DB_USER=root -e DB_PASSWD=admin -e DB_NAME=$1 -e DB_PREFIX=ps_  -e PS_DOMAIN=localhost:$2 -e PS_FOLDER_ADMIN=admin123 -e PS_FOLDER_INSTALL=install123 -e PS_LANGUAGE=en -e PS_COUNTRY=FR  -e ADMIN_MAIL=demo@prestashop.com -e ADMIN_PASSWD=prestashop_demo -e PS_DEV_MODE=1 $3
