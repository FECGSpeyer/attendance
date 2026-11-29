-- Gemeinde App: neue und geänderte Termine sofort melden (4.19.31)
--
-- Bisher hat der Webhook (pg_net) die Gemeinde App nur bei Änderungen an
-- ORG-Plänen angestoßen; neue Proben, Übungen, Vorträge usw. kamen erst mit dem
-- 5-Minuten-Abgleich an. Jetzt meldet jede Änderung an einem Termin einer
-- verknüpften Organisation (anlegen, verschieben, Zeit/Ort/Titel/Art ändern,
-- archivieren, löschen) sich sofort. Die Gemeinde App fasst mehrere Meldungen
-- kurz hintereinander zu einem Abgleich zusammen.
--
-- Voraussetzung: add_gemeinde_app_plan_edit.sql ist gelaufen und
-- tenant_groups.gemeinde_app_webhook_url ist gesetzt.

-- Webhook: Gemeinde App sofort über Änderungen an ORG-Plänen und an Terminen
-- der Gruppen informieren (neu, verschoben, umbenannt, archiviert, gelöscht).
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE OR REPLACE FUNCTION fecg_notify_gemeinde_app() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_org bigint;
  v_url text;
BEGIN
  IF TG_TABLE_NAME = 'attendance' THEN
    -- Nur Felder, die die Bridge weitergibt (Plan und Termin); das Eintragen
    -- der Anwesenheit selbst löst keinen Aufruf aus.
    IF TG_OP = 'UPDATE' AND NEW.plan IS NOT DISTINCT FROM OLD.plan
       AND NEW.extra_plans IS NOT DISTINCT FROM OLD.extra_plans
       AND NEW.is_org_plan IS NOT DISTINCT FROM OLD.is_org_plan
       AND NEW.date IS NOT DISTINCT FROM OLD.date
       AND NEW.archived IS NOT DISTINCT FROM OLD.archived
       AND NEW.start_time IS NOT DISTINCT FROM OLD.start_time
       AND NEW.end_time IS NOT DISTINCT FROM OLD.end_time
       AND NEW.place IS NOT DISTINCT FROM OLD.place
       AND NEW."typeInfo" IS NOT DISTINCT FROM OLD."typeInfo"
       AND NEW.type_id IS NOT DISTINCT FROM OLD.type_id
       AND NEW."tenantId" IS NOT DISTINCT FROM OLD."tenantId" THEN
      RETURN NULL;
    END IF;
    SELECT tenant_group INTO v_org FROM tenant_group_tenants
      WHERE tenant_id = CASE WHEN TG_OP = 'DELETE' THEN OLD."tenantId" ELSE NEW."tenantId" END
      LIMIT 1;
  ELSE
    v_org := CASE WHEN TG_OP = 'DELETE' THEN OLD.org_id ELSE NEW.org_id END;
  END IF;
  IF v_org IS NULL THEN RETURN NULL; END IF;

  SELECT gemeinde_app_webhook_url INTO v_url FROM tenant_groups WHERE id = v_org AND fecg_link_enabled = true;
  IF coalesce(v_url, '') = '' THEN RETURN NULL; END IF;

  PERFORM net.http_post(
    url := v_url,
    body := jsonb_build_object('org', v_org, 'table', TG_TABLE_NAME),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- Ein Fehler beim Benachrichtigen darf das Speichern nie verhindern.
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS attendance_notify_gemeinde_app ON attendance;
CREATE TRIGGER attendance_notify_gemeinde_app
  AFTER INSERT OR UPDATE OR DELETE ON attendance
  FOR EACH ROW EXECUTE FUNCTION fecg_notify_gemeinde_app();

DROP TRIGGER IF EXISTS shared_plans_notify_gemeinde_app ON shared_plans;
CREATE TRIGGER shared_plans_notify_gemeinde_app
  AFTER INSERT OR UPDATE OR DELETE ON shared_plans
  FOR EACH ROW EXECUTE FUNCTION fecg_notify_gemeinde_app();

