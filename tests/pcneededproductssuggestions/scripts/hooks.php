<?php
// Deletes the needed product of rule 4 and the needed combination of rule 2, then prints remaining rules.
define('_PS_ADMIN_DIR_', '/var/www/html/' . $argv[1]);
require '/var/www/html/config/config.inc.php';
Context::getContext()->employee = new Employee(1);
Shop::setContext(Shop::CONTEXT_ALL);
$db = Db::getInstance();
$r2 = $db->getRow('SELECT * FROM ' . _DB_PREFIX_ . 'pcnps_rule WHERE id_pcnps_rule = 2');
$r4 = $db->getRow('SELECT * FROM ' . _DB_PREFIX_ . 'pcnps_rule WHERE id_pcnps_rule = 4');
echo 'before: ' . $db->getValue('SELECT GROUP_CONCAT(id_pcnps_rule) FROM ' . _DB_PREFIX_ . 'pcnps_rule') . "\n";
$c = new Combination((int) $r2['id_product_attribute_needed']);
echo 'delete combination ' . $c->id . ': ' . var_export($c->delete(), true) . "\n";
$p = new Product((int) $r4['id_product_needed']);
echo 'delete product ' . $p->id . ': ' . var_export($p->delete(), true) . "\n";
echo 'after: ' . $db->getValue('SELECT GROUP_CONCAT(id_pcnps_rule) FROM ' . _DB_PREFIX_ . 'pcnps_rule') . "\n";
echo 'orphans shop/lang: ' . $db->getValue('SELECT COUNT(*) FROM ' . _DB_PREFIX_ . 'pcnps_rule_shop WHERE id_pcnps_rule NOT IN (SELECT id_pcnps_rule FROM ' . _DB_PREFIX_ . 'pcnps_rule)')
  . '/' . $db->getValue('SELECT COUNT(*) FROM ' . _DB_PREFIX_ . 'pcnps_rule_lang WHERE id_pcnps_rule NOT IN (SELECT id_pcnps_rule FROM ' . _DB_PREFIX_ . 'pcnps_rule)') . "\n";
echo 'positions src1: ' . $db->getValue('SELECT GROUP_CONCAT(position ORDER BY position) FROM ' . _DB_PREFIX_ . 'pcnps_rule WHERE id_product_source = 1') . "\n";
