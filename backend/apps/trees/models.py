import uuid

from django.conf import settings
from django.db import models

from apps.activity.numbering import assign_number


class Tree(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    number = models.PositiveIntegerField(unique=True, editable=False)
    name = models.CharField(max_length=200, default="Untitled tree")
    description = models.TextField(blank=True)
    case = models.ForeignKey(
        "cases.Case", null=True, blank=True, on_delete=models.SET_NULL, related_name="trees"
    )
    viewport = models.JSONField(default=dict, blank=True)
    is_synthetic = models.BooleanField(default=False)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]

    def save(self, *args, **kwargs):
        assign_number(self, 1)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"Tree {self.number}: {self.name}"


class TreeMember(models.Model):
    class Sex(models.TextChoices):
        FEMALE = "female", "Female"
        MALE = "male", "Male"
        UNKNOWN = "unknown", "Unknown"

    class Marital(models.TextChoices):
        SINGLE = "single", "Single"
        MARRIED = "married", "Married"
        DIVORCED = "divorced", "Divorced"
        WIDOWED = "widowed", "Widowed"
        SEPARATED = "separated", "Separated"
        UNKNOWN = "unknown", "Unknown"

    class Vital(models.TextChoices):
        LIVING = "living", "Living"
        DECEASED = "deceased", "Deceased"
        UNKNOWN = "unknown", "Unknown"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tree = models.ForeignKey(Tree, on_delete=models.CASCADE, related_name="members")
    first_name = models.CharField(max_length=120, blank=True)
    last_name = models.CharField(max_length=120, blank=True)
    sex = models.CharField(max_length=8, choices=Sex.choices, default=Sex.UNKNOWN)
    birth_date = models.DateField(null=True, blank=True)
    death_date = models.DateField(null=True, blank=True)
    birth_location = models.CharField(max_length=200, blank=True)
    death_location = models.CharField(max_length=200, blank=True)
    marital_status = models.CharField(max_length=10, choices=Marital.choices, default=Marital.UNKNOWN)
    vital_status = models.CharField(max_length=10, choices=Vital.choices, default=Vital.UNKNOWN)
    notes = models.TextField(blank=True)
    sequence = models.ForeignKey(
        "sequences.Sequence", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    pos_x = models.FloatField(default=0)
    pos_y = models.FloatField(default=0)


class TreeRelationship(models.Model):
    """Directed edge: `source` is the <relationship_type> of `target`.

    Every edge carries an evidence state so hypotheses stay separate from documented
    facts (Tech spec 3.7). Spouse/partner edges may repeat with dates to record multiple
    marriages and divorces.
    """

    class Type(models.TextChoices):
        PARENT = "parent", "Parent"
        STEP_PARENT = "step_parent", "Step-parent"
        ADOPTIVE_PARENT = "adoptive_parent", "Adoptive parent"
        GRANDPARENT = "grandparent", "Grandparent"
        GREAT_GRANDPARENT = "great_grandparent", "Great-grandparent"
        SPOUSE = "spouse", "Spouse"
        EX_SPOUSE = "ex_spouse", "Ex-spouse (divorced)"
        PARTNER = "partner", "Partner"
        SIBLING = "sibling", "Sibling"
        HALF_SIBLING = "half_sibling", "Half-sibling"
        STEP_SIBLING = "step_sibling", "Step-sibling"
        AUNT_UNCLE = "aunt_uncle", "Aunt / Uncle"
        GREAT_AUNT_UNCLE = "great_aunt_uncle", "Great-aunt / Great-uncle"
        COUSIN = "cousin", "Cousin"
        GUARDIAN = "guardian", "Guardian"
        OTHER = "other", "Other"

    class Evidence(models.TextChoices):
        DOCUMENTED = "documented", "Documented"
        GENETIC = "genetic", "Genetically supported"
        HYPOTHESIZED = "hypothesized", "Hypothesized"
        DISPUTED = "disputed", "Disputed"
        UNKNOWN = "unknown", "Unknown"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    tree = models.ForeignKey(Tree, on_delete=models.CASCADE, related_name="relationships")
    source = models.ForeignKey(TreeMember, on_delete=models.CASCADE, related_name="+")
    target = models.ForeignKey(TreeMember, on_delete=models.CASCADE, related_name="+")
    relationship_type = models.CharField(max_length=24, choices=Type.choices)
    evidence_state = models.CharField(max_length=16, choices=Evidence.choices, default=Evidence.DOCUMENTED)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)
