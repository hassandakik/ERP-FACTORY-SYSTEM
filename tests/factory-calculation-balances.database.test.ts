import { Client } from "pg";
import { expect, it } from "vitest";
import { replayStockQuery } from "../server/services/factory/manualRawStock";
import { loadContainerPlannerSource } from "../server/routes/factory/stock-allocation-v5/container-planner-source";

it("retains manual consumption through the first receipt and counts reopened scans once", async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query(`
      CREATE TEMP TABLE factory_raw_stock AS TABLE public.factory_raw_stock WITH NO DATA;
      CREATE TEMP TABLE factory_containers AS TABLE public.factory_containers WITH NO DATA;
      CREATE TEMP TABLE factory_mix_batches AS TABLE public.factory_mix_batches WITH NO DATA;
      CREATE TEMP TABLE factory_mix_batch_sources AS TABLE public.factory_mix_batch_sources WITH NO DATA;
      CREATE TEMP TABLE factory_raw_material_adjustments AS TABLE public.factory_raw_material_adjustments WITH NO DATA;
      INSERT INTO factory_raw_material_adjustments(company_id,supplier_id,type,kg) VALUES(5,6,'ADD',1000);
      INSERT INTO factory_mix_batches(id,company_id,status) VALUES(10,5,'CLOSED'),(11,5,'OPEN');
      INSERT INTO factory_mix_batch_sources(mix_batch_id,supplier_id,weight_kg) VALUES(10,6,600),(11,6,200);
    `);
    const { sql, params } = replayStockQuery(5, 6);
    const remaining = async () => Number((await client.query(sql, params)).rows[0].kg);
    expect(await remaining()).toBe(400);
    await client.query(`
      INSERT INTO factory_containers(id,company_id,supplier_id,status) VALUES(7,5,6,'OFFLOADED');
      INSERT INTO factory_raw_stock(company_id,container_id,received_kg,used_kg) VALUES(5,7,600,0);
    `);
    expect(await remaining()).toBe(1000);
    await client.query(`
      CREATE TEMP TABLE factory_bales AS TABLE public.factory_bales WITH NO DATA;
      CREATE TEMP TABLE customer_order_bales AS TABLE public.customer_order_bales WITH NO DATA;
      CREATE TEMP TABLE customer_orders AS TABLE public.customer_orders WITH NO DATA;
      CREATE TEMP TABLE customer_proformas AS TABLE public.customer_proformas WITH NO DATA;
      CREATE TEMP TABLE customer_proforma_lines AS TABLE public.customer_proforma_lines WITH NO DATA;
      CREATE TEMP TABLE customer_order_expected_lines AS TABLE public.customer_order_expected_lines WITH NO DATA;
      INSERT INTO factory_bales(id,company_id,article_code,status) SELECT i,5,'TEST','IN_STOCK' FROM generate_series(1,100) i;
      INSERT INTO customer_orders(id,company_id,status,proforma_id_used) VALUES(1,5,'LOADING',1);
      INSERT INTO customer_order_bales(order_id,bale_id) SELECT 1,i FROM generate_series(1,20) i;
      INSERT INTO customer_proformas(id,company_id) VALUES(1,5);
      INSERT INTO customer_proforma_lines(proforma_id,article_code,quantity) VALUES(1,'TEST',20);
    `);
    const free = async () => (await loadContainerPlannerSource(client, 5))[0]?.freeToPromise;
    expect(await free()).toBe(80);
    await client.query("UPDATE factory_bales SET status='RESERVED_FOR_ORDER' WHERE id<=20");
    expect(await free()).toBe(80);
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
});
