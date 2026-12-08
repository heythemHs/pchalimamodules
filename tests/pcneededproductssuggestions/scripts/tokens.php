<?php
// Prints legacy admin tokens for employee 1 as JSON (test helper).
define('_PS_ADMIN_DIR_', '/var/www/html/admin123');
require '/var/www/html/config/config.inc.php';
$out = [];
foreach (['AdminModules', 'AdminPcnpsRule', 'AdminProducts', 'AdminShop', 'AdminShopUrl', 'AdminLogs'] as $tab) {
    $out[$tab] = Tools::getAdminToken($tab . (int) Tab::getIdFromClassName($tab) . '1');
}
echo json_encode($out);
