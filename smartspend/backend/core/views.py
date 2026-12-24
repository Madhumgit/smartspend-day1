from rest_framework import viewsets
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from .models import Category, Transaction
from .serializers import CategorySerializer, RegisterSerializer, TransactionSerializer

CATEGORY_COLORS = ["#F59E0B", "#38BDF8", "#F472B6", "#A78BFA", "#34D399", "#FB7185", "#22D3EE"]
DEFAULTS = [
    ("Food", CATEGORY_COLORS[0]),
    ("Travel", CATEGORY_COLORS[1]),
    ("Shopping", CATEGORY_COLORS[2]),
    ("Bills", CATEGORY_COLORS[3]),
    ("Entertainment", CATEGORY_COLORS[4]),
]

@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def register(request):
    form = RegisterSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    user = form.save()
    Category.objects.bulk_create([
        Category(user=user, name=name, color=color) for name, color in DEFAULTS
    ])
    return Response({"token": Token.objects.create(user=user).key}, status=201)

class Owned(viewsets.ModelViewSet):
    """Every query is limited to the logged-in user."""
    def get_queryset(self):
        return self.serializer_class.Meta.model.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

class CategoryViewSet(Owned):
    serializer_class = CategorySerializer

    def perform_create(self, serializer):
        color = self.request.data.get("color")
        if not color:
            count = Category.objects.filter(user=self.request.user).count()
            color = CATEGORY_COLORS[count % len(CATEGORY_COLORS)]
        serializer.save(user=self.request.user, color=color)

    def perform_destroy(self, category):
        category.is_active = False  # old transactions keep their category
        category.save()

class TransactionViewSet(Owned):
    serializer_class = TransactionSerializer

    def get_queryset(self):
        return super().get_queryset().select_related("category")
