from rest_framework.decorators import api_view
from rest_framework.response import Response

from .assistant import envelopes_for


@api_view(["GET"])
def envelopes(request):
    return Response(envelopes_for(request.user))
