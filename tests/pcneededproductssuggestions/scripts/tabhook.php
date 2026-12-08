<?php
define('_PS_ADMIN_DIR_', '/var/www/html/' . $argv[1]);
require '/var/www/html/config/config.inc.php';
$ctx = Context::getContext();
$ctx->employee = new Employee(1);
$ctx->controller = new AdminController();
$html = Hook::exec('displayAdminProductsExtra', ['id_product' => 1], Module::getModuleIdByName('pcneededproductssuggestions'));
$text = trim(preg_replace('/\s+/', ' ', strip_tags($html)));
echo 'len=' . strlen($html) . ' rows=' . substr_count($html, '<tr') . "\n" . substr($text, 0, 400) . "\n";
preg_match_all('/href="([^"]+)"/', $html, $m);
echo implode("\n", array_slice(array_unique($m[1]), 0, 4)), "\n";
