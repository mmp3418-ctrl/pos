type PlaceholderPageProps = {
  title: string;
  description: string;
};

export function PlaceholderPage({ title, description }: PlaceholderPageProps) {
  return (
    <section className="rounded-lg border border-border bg-surface p-6 shadow-none">
      <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
      <p className="mt-3 max-w-2xl text-base text-muted">{description}</p>
      <div className="mt-6 rounded-md border border-dashed border-border bg-surface-raised px-4 py-8 text-center">
        <p className="text-sm text-foreground">هذه الصفحة جاهزة للربط لاحقًا.</p>
        <p className="mt-1 text-sm text-muted">
          لن تُضاف عمليات البيع أو المخزون أو التقارير في مرحلة التأسيس الحالية.
        </p>
      </div>
    </section>
  );
}
