FROM python:3.11-alpine AS builder

WORKDIR /app

COPY requirements.txt .
RUN pip install --user --no-cache-dir -r requirements.txt

FROM python:3.11-alpine AS production

RUN addgroup -g 1001 -S appgroup && \
    adduser -S -D -u 1001 appuser appgroup

WORKDIR /app

COPY --from=builder /root/.local /home/appuser/.local
COPY app.py .
COPY static/ static/
COPY templates/ templates/

RUN chown -R appuser:appgroup /app

USER appuser

ENV PATH=/home/appuser/.local/bin:$PATH
ENV PYTHONPATH=/home/appuser/.local/lib/python3.11/site-packages:$PYTHONPATH

EXPOSE 5000

CMD ["python", "app.py"]