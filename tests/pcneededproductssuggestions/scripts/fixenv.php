<?php
// Test environment fix: tax rules group #1 (missing after an offline install) + removal of half-duplicated products.
define('_PS_ADMIN_DIR_', '/var/www/html/' . $argv[1]);
require '/var/www/html/config/config.inc.php';
Context::getContext()->employee = new Employee(1);
Shop::setContext(Shop::CONTEXT_ALL);
$db = Db::getInstance();
if (!$db->getValue('SELECT 1 FROM ' . _DB_PREFIX_ . 'tax_rules_group WHERE id_tax_rules_group = 1')) {
    $db->insert('tax_rules_group', ['id_tax_rules_group' => 1, 'name' => 'Test tax', 'active' => 1, 'deleted' => 0, 'date_add' => date('Y-m-d H:i:s'), 'date_upd' => date('Y-m-d H:i:s')]);
    foreach (Shop::getShops(false, null, true) as $idShop) {
        $db->insert('tax_rules_group_shop', ['id_tax_rules_group' => 1, 'id_shop' => (int) $idShop]);
    }
    echo "tax group added\n";
}
foreach ($db->executeS('SELECT id_product FROM ' . _DB_PREFIX_ . 'product WHERE id_product > 19') as $row) {
    $p = new Product((int) $row['id_product']);
    echo 'delete ' . $p->id . ' ' . var_export($p->delete(), true) . "\n";
}
echo 'rules: ' . $db->getValue('SELECT GROUP_CONCAT(id_pcnps_rule, ":", id_product_source) FROM ' . _DB_PREFIX_ . 'pcnps_rule') . "\n";
