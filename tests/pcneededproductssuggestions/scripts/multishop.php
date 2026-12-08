<?php
// Enables multistore and creates "Shop 2" (same domain, virtual URI /shop2/) with data copied from shop 1.
$adminDir = $argv[1];
$domain = $argv[2];
define('_PS_ADMIN_DIR_', '/var/www/html/' . $adminDir);
require '/var/www/html/config/config.inc.php';
Context::getContext()->employee = new Employee(1);
Configuration::updateGlobalValue('PS_MULTISHOP_FEATURE_ACTIVE', 1);
if ($old = (int) Shop::getIdByName('Shop 2')) {
    $o = new Shop($old);
    foreach (ShopUrl::getShopUrls($old) as $u) { $u->delete(); }
    $o->deleted = 0;
    Db::getInstance()->delete('shop', 'id_shop = ' . $old);
    foreach (Shop::getAssoTables() as $t => $def) {
        if ($def['type'] === 'shop') { Db::getInstance()->delete($t . '_shop', 'id_shop = ' . $old); }
    }
    echo "removed half-created shop $old\n";
}
// AdminShop form sends the category tree; copyShopData() reads it
$_POST['categoryBox'] = array_column(Db::getInstance()->executeS('SELECT id_category FROM ' . _DB_PREFIX_ . 'category'), 'id_category');
$src = new Shop(1);
$shop = new Shop();
$shop->name = 'Shop 2';
$shop->id_shop_group = 1;
$shop->id_category = $src->id_category;
$shop->theme_name = $src->theme_name;
$shop->color = '';
$shop->active = 1;
if (!$shop->add()) {
    exit("shop add failed\n");
}
$import = [];
foreach (Shop::getAssoTables() as $table => $def) {
    $import[$table] = true;
}
$shop->copyShopData(1, $import);
$url = new ShopUrl();
$url->id_shop = (int) $shop->id;
$url->domain = $domain;
$url->domain_ssl = $domain;
$url->physical_uri = '/';
$url->virtual_uri = 'shop2/';
$url->main = 1;
$url->active = 1;
if (!$url->add()) {
    exit("url add failed\n");
}
// configuration copied per shop where needed
Tools::generateHtaccess();
Tools::clearSf2Cache();
echo 'created shop ' . $shop->id . ' tables=' . count($import) . ' pcnps_asso=' . (isset($import['pcnps_rule']) ? 'yes' : 'no') . "\n";
