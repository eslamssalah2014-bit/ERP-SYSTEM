export async function register() {
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.SANAD_DISABLE_BOOT_MIGRATIONS !== '1'
  ) {
    try {
      const { TenantMigrationService } = await import(
        '@/lib/saas/tenant-connection-manager'
      );
      await TenantMigrationService.runAllPendingMigrations({
        actorEmail: 'system-startup@mokhalasa.local',
        onlySchemaPerTenant: true,
      });
    } catch (err: any) {
      console.warn(
        '[Instrumentation] Automatic tenant migration runner notice:',
        err?.message || err
      );
    }
  }
}
