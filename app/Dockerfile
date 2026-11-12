# ShopFast container image
# (Written in a hurry by the dev team. Ticket 04 asks you to fix it.)
FROM python:3.8

ENV DB_PASSWORD="Wint3r-Is-C0ming-2024!"

WORKDIR /app
COPY . .

RUN apt-get update && apt-get install -y iputils-ping curl vim netcat-traditional
RUN pip install -r requirements.txt

EXPOSE 5000
CMD ["python", "app.py"]
