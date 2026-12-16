from django.db import migrations, models


def recompute(apps, schema_editor):
    """Rewrite every sample's ID in the new CODIS Specimen ID format."""
    from apps.sequences.codis import compute_specimen_ids

    Sequence = apps.get_model("sequences", "Sequence")
    Case = apps.get_model("cases", "Case")
    Sequence.objects.filter(case__isnull=True).update(codis_specimen_id="")
    for case in Case.objects.all():
        samples = list(Sequence.objects.filter(case=case).order_by("collection_date", "created_at", "number"))
        for s, new in zip(samples, compute_specimen_ids(samples, case.case_number)):
            Sequence.objects.filter(pk=s.pk).update(codis_specimen_id=new)


class Migration(migrations.Migration):
    dependencies = [
        ("sequences", "0001_initial"),
        ("cases", "0001_initial"),
    ]

    operations = [
        migrations.RenameField("sequence", "codis_id", "codis_specimen_id"),
        migrations.AlterField(
            model_name="sequence",
            name="codis_specimen_id",
            field=models.CharField("CODIS Specimen ID", max_length=64, blank=True, editable=False, db_index=True),
        ),
        migrations.RunPython(recompute, migrations.RunPython.noop),
    ]
