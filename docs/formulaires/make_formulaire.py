import sys
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, white
from reportlab.pdfbase.pdfmetrics import stringWidth

GREEN=HexColor('#0B5D4B'); AMBER=HexColor('#F2A516'); INK=HexColor('#13201A'); GROUND=HexColor('#F4F5F0'); MUTED=HexColor('#4A5A52'); LINE=HexColor('#D5DACD')
W,H=A4; M=36
out=sys.argv[1]
c=canvas.Canvas(out,pagesize=A4); c.setTitle('OLA STATION - Valeurs a confirmer'); c.setAuthor('OLA STATION')
form=c.acroForm
y=H-M; page=[1]; n=[0]

def fid(p): n[0]+=1; return f'{p}_{n[0]}'

def footer():
    c.setFont('Helvetica',7.5); c.setFillColor(MUTED)
    c.drawString(M,22,'OLA STATION · Valeurs à confirmer · Station Ola Latrie')
    c.drawRightString(W-M,22,f'Page {page[0]}')

def newpage():
    global y
    footer(); c.showPage(); page[0]+=1; y=H-M

def need(h):
    if y-h<40: newpage()

def wrap(text,font,size,width):
    words=text.split(); lines=[]; cur=''
    for w in words:
        t=(cur+' '+w).strip()
        if stringWidth(t,font,size)<=width: cur=t
        else: lines.append(cur); cur=w
    if cur: lines.append(cur)
    return lines

def para(text,size=9.5,color=INK,font='Helvetica',gap=4,width=None):
    global y
    lines=wrap(text,font,size,width or W-2*M)
    need(len(lines)*(size+3)+gap)
    c.setFont(font,size); c.setFillColor(color)
    for l in lines: c.drawString(M,y-size,l); y-=size+3
    y-=gap

def section(num,title,hint=None,keep=70):
    global y
    need(keep)
    y-=8
    c.setFillColor(GREEN); c.circle(M+9,y-9,9,stroke=0,fill=1)
    c.setFillColor(white); c.setFont('Helvetica-Bold',10); c.drawCentredString(M+9,y-12.5,str(num))
    c.setFillColor(GREEN); c.setFont('Helvetica-Bold',13); c.drawString(M+25,y-14,title)
    y-=24
    if hint: para(hint,8.8,MUTED,gap=4)

def text_field(x,yy,w,h=17,name='f',tip=''):
    form.textfield(name=fid(name),tooltip=tip or name,x=x,y=yy,width=w,height=h,borderColor=LINE,fillColor=HexColor('#FFFFFF'),textColor=INK,borderWidth=1,fontName='Helvetica',fontSize=9.5,forceBorder=True)

def check(x,yy,name,tip=''):
    form.checkbox(name=fid(name),tooltip=tip or name,x=x,y=yy,size=13,borderColor=GREEN,fillColor=HexColor('#FFFFFF'),buttonStyle='check',borderWidth=1,forceBorder=True)

# colonnes du tableau « proposition »
LX,LW=M,190; PX,PW=M+196,128; CX=M+330; FX=M+372; FW=W-M-FX
def head():
    global y
    need(22)
    c.setFillColor(GROUND); c.rect(M,y-18,W-2*M,18,stroke=0,fill=1)
    c.setFillColor(INK); c.setFont('Helvetica-Bold',8.5)
    c.drawString(LX+5,y-12.5,'Sujet'); c.drawString(PX,y-12.5,'Notre proposition')
    c.drawCentredString(CX+6,y-12.5,"D'accord"); c.drawString(FX,y-12.5,'Sinon, votre valeur')
    y-=22

def row(label,prop,sub=None,key='v'):
    global y
    ll=wrap(label,'Helvetica-Bold',9.3,LW-6); pl=wrap(prop,'Helvetica',9,PW)
    sl=wrap(sub,'Helvetica',7.8,LW-6) if sub else []
    h=max(len(ll)*12+len(sl)*10,len(pl)*11.5,18)+10
    need(h)
    top=y
    c.setFont('Helvetica-Bold',9.3); c.setFillColor(INK)
    yy=top-12
    for l in ll: c.drawString(LX+5,yy,l); yy-=12
    c.setFont('Helvetica',7.8); c.setFillColor(MUTED)
    for l in sl: c.drawString(LX+5,yy+1,l); yy-=10
    c.setFont('Helvetica',9); c.setFillColor(GREEN)
    yy=top-12
    for l in pl: c.drawString(PX,yy,l); yy-=11.5
    mid=top-h/2
    check(CX,mid-6.5,key+'_ok',label+" - d'accord")
    text_field(FX,mid-8.5,FW,name=key,tip=label+' - votre valeur')
    y=top-h
    c.setStrokeColor(LINE); c.setLineWidth(0.6); c.line(M,y,W-M,y)

def blank_rows(cols,count,key):
    """cols : [(titre, largeur)]"""
    global y
    need(22+count*24)
    c.setFillColor(GROUND); c.rect(M,y-18,W-2*M,18,stroke=0,fill=1)
    c.setFillColor(INK); c.setFont('Helvetica-Bold',8.5)
    x=M
    for t,w in cols: c.drawString(x+4,y-12.5,t); x+=w
    y-=22
    for i in range(count):
        x=M
        for t,w in cols:
            text_field(x+2,y-20,w-6,name=f'{key}_{t[:6]}',tip=f'{t} ligne {i+1}')
            x+=w
        y-=24
    y-=4

def labeled(label,key,width=None,x=None):
    global y
    need(26)
    c.setFont('Helvetica-Bold',9.3); c.setFillColor(INK); c.drawString(M,y-13,label)
    lw=stringWidth(label,'Helvetica-Bold',9.3)+10
    text_field(M+max(lw,150),y-18,(width or (W-2*M-max(lw,150))),name=key,tip=label)
    y-=25

def choices(label,opts,key):
    global y
    need(26)
    c.setFont('Helvetica-Bold',9.3); c.setFillColor(INK); c.drawString(M,y-13,label)
    x=M+250
    c.setFont('Helvetica',9.3)
    for o in opts:
        check(x,y-16,key+'_'+o[:8],label+' : '+o); c.setFillColor(INK); c.drawString(x+18,y-13,o); x+=18+stringWidth(o,'Helvetica',9.3)+22
    y-=25

# ---------- Couverture ----------
c.setFillColor(GREEN); c.roundRect(M,y-112,W-2*M,112,12,stroke=0,fill=1)
c.setFillColor(AMBER); c.roundRect(M+18,y-30,150,17,8,stroke=0,fill=1)
c.setFillColor(INK); c.setFont('Helvetica-Bold',8.5); c.drawString(M+28,y-25,'À REMPLIR PAR LA GÉRANCE')
c.setFillColor(white); c.setFont('Helvetica-Bold',22); c.drawString(M+18,y-58,'OLA STATION')
c.setFont('Helvetica-Bold',14); c.drawString(M+18,y-78,'Les vraies valeurs de votre station')
c.setFont('Helvetica',9.5); c.drawString(M+18,y-97,'Prix, points, plafonds, niveaux et cadeaux · Station Ola Latrie, Abidjan')
y-=128
para("Ce formulaire nous permet de régler l'application avec vos chiffres réels. Pour chaque ligne, nous avons mis une proposition : "
     "si elle vous convient, cochez « D'accord » ; sinon, écrivez votre valeur à droite. Toutes ces valeurs restent modifiables plus tard "
     "depuis le back-office.",9.5)
para("Vous pouvez remplir ce PDF directement sur ordinateur ou téléphone (Adobe Acrobat Reader, gratuit), ou l'imprimer et le remplir au stylo, "
     "puis nous le renvoyer (photo acceptée).",8.8,MUTED)
para("Rappel : le pompiste saisit toujours la SOMME payée par le client. Les litres sont calculés par l'application et les points sont "
     "calculés sur la somme, jamais sur les litres.",8.8,GREEN,'Helvetica-Bold',gap=2)

# ---------- 1. Station ----------
section(1,'La station','Pour créer votre station et les comptes dans l\'application.')
labeled('Nom de la station','st_nom')
labeled('Adresse / quartier','st_adresse')
labeled('Nom et prénom du gérant','st_gerant')
labeled('Téléphone du gérant','st_tel_gerant')
labeled('Nombre de pompes','st_pompes',60)
para("Carburants vendus à chaque pompe (ex. : Pompe 1 : Super + Gasoil) :",9.3,INK,'Helvetica-Bold',gap=2)
blank_rows([('Pompe',80),('Carburants (Super, Gasoil, Pétrole...)',W-2*M-80)],4,'pompe')
choices('La station a-t-elle une boutique ?',['Oui','Non'],'boutique')
choices('Un service de lavage ?',['Oui','Non'],'lavage')
labeled('Autres services (vidange, gonflage...)','st_services')

section(2,'Les pompistes','Chaque pompiste aura un code personnel et un code PIN secret à 4 chiffres (remis en main propre).',keep=260)
blank_rows([('Prénom',140),('Nom',150),('Téléphone',W-2*M-290)],8,'pomp')

# ---------- 3. Prix ----------
section(3,'Les prix du jour','Le prix au litre sert seulement à calculer les litres à partir de la somme payée. Le gérant le met à jour dans le back-office à chaque changement.')
head()
row('Prix du Super','875 F / litre',"exemple, à remplacer",'prix_super')
row('Prix du Gasoil','715 F / litre',"exemple, à remplacer",'prix_gasoil')
row('Autre carburant (Pétrole...)','-',None,'prix_autre')

# ---------- 4. Points ----------
section(4,'Les points de fidélité',"Exemple avec 1 point par tranche de 1 000 F : un client qui paie 12 500 F de carburant gagne 12 points.")
head()
row('Carburant','1 point par tranche de 1 000 F',None,'pts_carbu')
row('Boutique','1 point par tranche de 500 F',None,'pts_boutique')
row('Services (lavage...)','1 point par tranche de 500 F',None,'pts_services')
row('Les points expirent-ils ?','Non, jamais',"sinon : après combien de mois sans passage ?",'pts_expiration')

# ---------- 5. Plafonds ----------
section(5,'Les plafonds anti-fraude',"Au-delà de ces quantités en un seul passage, l'application bloque et le gérant est alerté. Ils évitent qu'un pompiste crédite des points sur de faux pleins.",keep=190)
head()
row('Moto','15 litres par passage',None,'plaf_moto')
row('Voiture / taxi','80 litres par passage',None,'plaf_voiture')
row('Gbaka / minicar','150 litres par passage',None,'plaf_gbaka')
row('Camion','600 litres par passage',None,'plaf_camion')
row('Total par client et par jour','300 litres',"tous passages confondus (hors camions)",'plaf_jour')

# ---------- 6. Visites ----------
section(6,'Les visites',"Une visite sert aux statistiques et aux offres (ex. « votre 10e visite »). Ces règles évitent de compter plusieurs passages rapprochés.")
head()
row('Montant minimum pour compter une visite','2 000 F',None,'visite_min')
row('Délai minimum entre deux visites','4 heures',None,'visite_delai')

# ---------- 7. Niveaux ----------
section(7,'Les niveaux des clients',"Le client monte de niveau selon les points gagnés. Chaque niveau peut donner droit à des cadeaux ou offres réservés.")
head()
row('Bronze','Dès l\'inscription',None,'niv_bronze')
row('Argent','500 points sur 3 mois',None,'niv_argent')
row('Or','1 500 points sur 3 mois',None,'niv_or')
para("Avantages que vous souhaitez donner à chaque niveau (facultatif) :",9.3,INK,'Helvetica-Bold',gap=2)
blank_rows([('Niveau',80),('Avantages',W-2*M-80)],3,'avantage')

# ---------- 8. Cadeaux ----------
section(8,'Le catalogue de cadeaux',"Le client échange ses points contre un cadeau à la pompe, avec son code PIN. Nos propositions : boisson fraîche = 50 points · lavage offert = 200 points · bon carburant de 5 000 F = 600 points.",keep=250)
choices('Garder ces trois propositions ?',['Oui','Non, voir ma liste'],'cadeaux_ok')
blank_rows([('Cadeau',200),('Points',70),('Stock (facultatif)',110),('Niveau minimum',W-2*M-380)],6,'cadeau')

# ---------- 9. Décisions ----------
section(9,'Deux décisions')
para("Inscription à la pompe : faut-il envoyer un code SMS au client pour vérifier que le numéro est bien le sien ? Plus sûr, mais chaque SMS coûte (environ 20 à 35 F).",9.3)
choices('Vérification par SMS à l\'inscription',['Oui','Non'],'sms_insc')
para("Prime au meilleur pompiste : l'application peut classer les pompistes (inscriptions, passages enregistrés). Souhaitez-vous récompenser le meilleur ?",9.3)
choices('Prime au meilleur pompiste',['Oui','Non','Plus tard'],'prime')
labeled('Si oui, laquelle et à quel rythme ?','prime_detail')

# ---------- 10. Remarques ----------
section(10,'Vos remarques')
need(100)
form.textfield(name=fid('remarques'),tooltip='Remarques',x=M,y=y-90,width=W-2*M,height=88,borderColor=LINE,fillColor=HexColor('#FFFFFF'),textColor=INK,borderWidth=1,fontName='Helvetica',fontSize=9.5,fieldFlags='multiline',forceBorder=True)
y-=100
need(40)
labeled('Rempli par (nom)','signe_nom',200)
labeled('Date','signe_date',120)
para("Merci ! Renvoyez ce document rempli : nous réglons l'application avec vos valeurs avant le lancement.",9.5,GREEN,'Helvetica-Bold')
footer(); c.save()
