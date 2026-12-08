DELETE FROM ps_pcnps_rule_lang WHERE id_pcnps_rule > 3;
DELETE FROM ps_pcnps_rule_shop WHERE id_pcnps_rule > 3 OR id_shop <> 1;
DELETE FROM ps_pcnps_rule WHERE id_pcnps_rule > 3;
ALTER TABLE ps_pcnps_rule AUTO_INCREMENT = 4;
DELETE cl FROM ps_configuration_lang cl JOIN ps_configuration c USING (id_configuration) WHERE c.name LIKE 'PCNEEDEDPRODUCTSSUGGESTIONS_%' AND (c.id_shop IS NOT NULL OR c.id_shop_group IS NOT NULL);
DELETE FROM ps_configuration WHERE name LIKE 'PCNEEDEDPRODUCTSSUGGESTIONS_%' AND (id_shop IS NOT NULL OR id_shop_group IS NOT NULL);
