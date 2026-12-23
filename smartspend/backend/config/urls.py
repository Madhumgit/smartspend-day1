from django.urls import include, path
from rest_framework.authtoken.views import obtain_auth_token
from rest_framework.routers import DefaultRouter
from core import views

router = DefaultRouter()
router.register("categories", views.CategoryViewSet, basename="category")
router.register("transactions", views.TransactionViewSet, basename="transaction")

urlpatterns = [
    path("api/auth/register/", views.register),
    path("api/auth/login/", obtain_auth_token),
    path("api/", include(router.urls)),
]
